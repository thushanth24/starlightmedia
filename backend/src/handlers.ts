import { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { v4 as uuidv4 } from 'uuid';
import type { APIGatewayRequestSimpleAuthorizerHandlerV2 } from 'aws-lambda';
import { Article, ArticleStatus, Category, Comment, Notification, Subscriber, User, UserRole } from './types';
import type { Article as ArticleModel } from './models/Article';
import { comparePasswords, createAuthResponse, generateRefreshToken, generateToken, getTokenFromHeaders, verifyToken } from './auth';
import { generateUploadUrl } from './utils/s3';
import { UserRepository } from './repositories/UserRepository';
import { ArticleRepository } from './repositories/ArticleRepository';
import { CategoryRepository } from './repositories/CategoryRepository';
import { CommentRepository } from './repositories/CommentRepository';
import { NotificationRepository } from './repositories/NotificationRepository';
import { SubscriberRepository } from './repositories/SubscriberRepository';

const allowedOrigins = new Set([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    process.env.ALLOWED_ORIGIN,
    process.env.NETLIFY_ORIGIN,
]);

const getCorsOrigin = (origin?: string) => {
    if (origin && allowedOrigins.has(origin.replace(/\/+$/, ''))) {
        return origin.replace(/\/+$/, '');
    }

    return process.env.ALLOWED_ORIGIN || 'http://localhost:3000';
};

const getAuthenticatedUser = (headers: unknown) => {
    const token = getTokenFromHeaders(headers);
    try {
        return token ? verifyToken(token) : null;
    } catch {
        return null;
    }
};

const adminRoutes = new Set(['POST /users', 'DELETE /users/{id}', 'GET /subscribers']);
const reviewerRoutes = new Set([
    'POST /articles/featured', 'PUT /articles/{id}/status', 'DELETE /articles/{id}',
    'POST /categories', 'PUT /categories/{id}', 'DELETE /categories/{id}',
    'GET /comments/pending', 'PUT /articles/{articleId}/comments/{commentId}/status',
]);

export const authorizeEditorialRequest: APIGatewayRequestSimpleAuthorizerHandlerV2 = async (event) => {
    const user = getAuthenticatedUser(event.headers);
    const canReview = user?.role === UserRole.ADMIN || user?.role === UserRole.EDITOR;
    if (!user || (!canReview && user.role !== UserRole.AUTHOR)) return { isAuthorized: false };
    if (adminRoutes.has(event.routeKey)) return { isAuthorized: user.role === UserRole.ADMIN };
    if (reviewerRoutes.has(event.routeKey)) return { isAuthorized: canReview };
    if (event.routeKey === 'PUT /users/{id}') {
        return { isAuthorized: user.role === UserRole.ADMIN || user.userId === event.pathParameters?.id };
    }
    if (event.routeKey === 'GET /notifications/user/{userId}') {
        return { isAuthorized: user.userId === event.pathParameters?.userId };
    }
    return { isAuthorized: true };
};

const respond = (statusCode: number, body: any, origin?: string) => ({
    statusCode,
    headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": getCorsOrigin(origin),
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token,X-Amz-User-Agent",
        "Access-Control-Allow-Methods": "OPTIONS,GET,POST,PUT,DELETE,PATCH",
        "Vary": "Origin",
    },
    body: JSON.stringify(body),
});

const validatePublicationDate = (value: unknown, status: ArticleStatus, now: number): string | undefined => {
    const timestamp = typeof value === 'string' ? Date.parse(value) : NaN;
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
        return 'Enter a valid publication date and time.';
    }
    if (status === ArticleStatus.PUBLISHED && timestamp > now) {
        return 'A published article must use the current time or an earlier date.';
    }
    if (status === ArticleStatus.SCHEDULED && timestamp <= now) {
        return 'Choose a future time to schedule publication.';
    }
};

// Mark successful anonymous GET responses as cacheable so browsers and any
// CDN in front of the API can serve repeat reads without hitting Lambda.
// Authenticated requests (dashboard views) are never marked cacheable.
const PUBLIC_CACHE_CONTROL = 'public, max-age=30, s-maxage=60, stale-while-revalidate=300';

const withPublicCache = <T extends { statusCode: number; headers: Record<string, string> }>(
    event: { headers?: Record<string, string | undefined> },
    result: T,
    cacheControl: string = PUBLIC_CACHE_CONTROL
): T => {
    const hasAuth = Boolean(event.headers?.authorization ?? event.headers?.Authorization);
    if (!hasAuth && result.statusCode === 200) {
        result.headers['Cache-Control'] = cacheControl;
    }
    return result;
};

import bcrypt from 'bcryptjs';

const slugify = (value: string) => {
    return value
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-+/g, '-');
};

const escapeHtml = (value: string) =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const toPlainText = (html: string | undefined, fallback: string): string => {
    if (!html) return fallback;
    const stripped = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return stripped || fallback;
};

const getYouTubeThumbnailUrl = (value: string | undefined): string => {
    if (!value) return '';

    try {
        const parsed = new URL(value.trim());
        const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
        let videoId = '';

        if (host === 'youtu.be') {
            videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
        } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
            videoId = parsed.searchParams.get('v') || '';
            if (!videoId) {
                const parts = parsed.pathname.split('/').filter(Boolean);
                if (['embed', 'shorts', 'live'].includes(parts[0]) && parts[1]) {
                    videoId = parts[1];
                }
            }
        }

        return videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : '';
    } catch {
        return '';
    }
};

const cdnDomain = (
    process.env.CDN_DOMAIN || ''
).replace(/\/+$/, '');
const cdnHost = (() => {
    try {
        return new URL(cdnDomain).host.toLowerCase();
    } catch {
        return '';
    }
})();

const getSiteOrigin = (): string => {
    const origin =
        process.env.SHARE_SITE_ORIGIN ||
        process.env.FRONTEND_ORIGIN ||
        process.env.ALLOWED_ORIGIN ||
        'http://localhost:3000';

    return origin.replace(/\/+$/, '');
};

const toAbsoluteUrl = (value: string | undefined, siteOrigin: string): string => {
    if (!value) return '';

    const trimmed = value.trim();
    if (!trimmed) return '';

    const rewriteToCdn = (absoluteUrl: string): string => {
        if (!absoluteUrl) return '';
        try {
            const parsed = new URL(absoluteUrl);
            const host = parsed.host.toLowerCase();

            if (cdnHost && host === cdnHost) {
                return parsed.toString();
            }

            const bucket = process.env.S3_BUCKET_NAME;
            const isS3Host = bucket && host.startsWith(`${bucket}.s3.`) && host.endsWith('.amazonaws.com');
            if (isS3Host) {
                const key = parsed.pathname.replace(/^\/+/, '');
                return key ? `${cdnDomain}/${key}` : cdnDomain;
            }

            return parsed.toString();
        } catch {
            return absoluteUrl;
        }
    };

    const absolute = (() => {
        if (trimmed.startsWith('//')) return `https:${trimmed}`;
        if (/^https?:\/\//i.test(trimmed)) return trimmed;
        const cleanPath = trimmed.replace(/^\/+/, '');
        const base = cdnDomain || siteOrigin;
        return `${base}/${cleanPath}`;
    })();

    return rewriteToCdn(absolute);
};

// Initialize repositories
const userRepository = new UserRepository();
const articleRepository = new ArticleRepository();
const categoryRepository = new CategoryRepository();
const commentRepository = new CommentRepository();
const notificationRepository = new NotificationRepository();
const subscriberRepository = new SubscriberRepository();

const normalizeParentCategoryId = (input: unknown): { provided: boolean; value: string | null } => {
    if (input === undefined) {
        return { provided: false, value: null };
    }

    if (input === null) {
        return { provided: true, value: null };
    }

    if (typeof input === 'string') {
        const trimmed = input.trim();
        return { provided: true, value: trimmed.length ? trimmed : null };
    }

    return { provided: false, value: null };
};

const buildCategoryLookup = (categories: Category[]): Record<string, Category> =>
    categories.reduce<Record<string, Category>>((acc, category) => {
        acc[category.id] = category;
        return acc;
    }, {});

const createsCycle = (candidateParentId: string, categoryId: string, lookup: Record<string, Category>): boolean => {
    let currentParentId: string | null | undefined = candidateParentId;

    while (currentParentId) {
        if (currentParentId === categoryId) {
            return true;
        }
        currentParentId = lookup[currentParentId]?.parentCategoryId ?? null;
    }

    return false;
};

// --- USER & AUTH ---
export const login: APIGatewayProxyHandlerV2 = async (event) => {
    const { email, password } = JSON.parse(event.body || '{}');

    if (!email || !password) {
        return respond(400, { message: 'Email and password are required' });
    }

    const trimmedEmail = String(email).trim().toLowerCase();

    try {
        const user = await userRepository.findByEmail(trimmedEmail);
        if (user) {
            if (!user.password) {
                return respond(401, { message: 'Invalid login credentials' });
            }
            
            const passwordMatches = await comparePasswords(password, user.password);
            if (passwordMatches) {
                const authResponse = createAuthResponse(user);
                try {
                    await userRepository.updateRefreshToken(user.id, authResponse.refreshToken);
                } catch (updateError) {
                    console.error('Failed to persist refresh token for user', updateError);
                }
                return respond(200, authResponse);
            }
        }
        return respond(401, { message: 'Invalid email or password' });
    } catch (error) {
        console.error('Login error:', error);
        return respond(500, { message: 'An error occurred during login' });
    }
};

export const getUsers: APIGatewayProxyHandlerV2 = async () => {
    try {
        const users = await userRepository.findAll();
        // Remove password hashes from response
        const usersWithoutPasswords = users.map(({ password, refreshToken, ...user }) => user);
        return respond(200, usersWithoutPasswords);
    } catch (error) {
        console.error('Error fetching users:', error);
        return respond(500, { message: 'Failed to fetch users' });
    }
};

export const getUser: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const userId = event.pathParameters?.userId ?? event.pathParameters?.id;
        if (!userId) {
            return respond(400, { message: 'User ID is required' });
        }
        
        const user = await userRepository.findById(userId);
        if (!user) {
            return respond(404, { message: 'User not found' });
        }
        
        return respond(200, { id: user.id, name: user.name, avatarUrl: user.avatarUrl, bio: user.bio });
    } catch (error) {
        console.error('Error fetching user:', error);
        return respond(500, { message: 'Failed to fetch user' });
    }
};

export const createUser: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const userData = JSON.parse(event.body || '{}');
        
        const requestedRole = userData.role || UserRole.AUTHOR;
        if (!userData.name) {
            return respond(400, { message: 'Name is required' });
        }
        if (!userData.email && requestedRole !== UserRole.AUTHOR) {
            return respond(400, { message: 'Email is required' });
        }

        // Profile-only authors do not need login credentials. Keep a unique
        // internal email so they remain compatible with the existing user-backed
        // article author model.
        userData.email = userData.email || `author-${uuidv4()}@profiles.starlight.local`;

        // Check if user with email already exists
        const existingUser = await userRepository.findByEmail(userData.email);
        if (existingUser) {
            return respond(409, { message: 'User with this email already exists' });
        }

        const providedPassword = typeof userData.password === 'string' && userData.password.trim().length > 0;
        const plainTextPassword = providedPassword 
            ? userData.password.trim()
            : uuidv4().substring(0, 8); // 8-char temporary password

        userData.password = await bcrypt.hash(plainTextPassword, 10);

        const newUser = await userRepository.createUser({
            name: userData.name,
            email: userData.email,
            password: userData.password,
            role: requestedRole,
            avatarUrl: userData.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(userData.name)}`,
            bio: userData.bio || '',
            phone: userData.phone || '',
            address: userData.address || '',
        });

        // Don't return password hash
        const { password, ...userWithoutPassword } = newUser;

        // Return the user, and the temporary password if it was generated
        const response: any = { ...userWithoutPassword };
        if (!providedPassword) {
            response.temporaryPassword = plainTextPassword;
        }

        return respond(201, response);
    } catch (error) {
        console.error('Error creating user:', error);
        return respond(500, { message: 'Failed to create user' });
    }
};

export const updateUser: APIGatewayProxyHandlerV2 = async (event) => {
    const { id } = event.pathParameters || {};
    if (!id) return respond(400, { message: 'User ID is required' });
    
    try {
        const userData = JSON.parse(event.body || '{}');
        const actor = getAuthenticatedUser(event.headers);
        if (Object.prototype.hasOwnProperty.call(userData, 'newPassword')) {
            if (actor?.userId !== id) return respond(403, { message: 'You can only change your own password.' });
            const { currentPassword, newPassword } = userData;
            if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
                newPassword.length < 8 || Buffer.byteLength(newPassword) > 72 || newPassword === currentPassword) {
                return respond(400, { message: 'Choose a different password of at least 8 characters and at most 72 UTF-8 bytes.' });
            }
            const user = await userRepository.findById(id);
            if (!user?.password || !await comparePasswords(currentPassword, user.password)) {
                return respond(400, { message: 'The current password is incorrect.' });
            }
            const changed = await userRepository.changePassword(id, user.password, await bcrypt.hash(newPassword, 10));
            if (!changed) return respond(409, { message: 'Your password changed. Sign in again and retry.' });
            return respond(200, { passwordChanged: true });
        }
        if (actor?.role !== UserRole.ADMIN) {
            for (const field of Object.keys(userData)) {
                if (!['name', 'bio', 'avatarUrl'].includes(field)) delete userData[field];
            }
        }
        delete userData.refreshToken;
        // Check if user exists
        const existingUser = await userRepository.findById(id);
        if (!existingUser) {
            return respond(404, { message: 'User not found' });
        }
        
        // Don't allow updating email to an existing one
        if (userData.email && userData.email !== existingUser.email) {
            const emailUser = await userRepository.findByEmail(userData.email);
            if (emailUser && emailUser.id !== id) {
                return respond(400, { message: 'Email already in use' });
            }
        }
        
        // Hash password if it's being updated
        if (userData.password) {
            userData.password = await bcrypt.hash(userData.password, 10);
        }
        
        const updatedUser = await userRepository.update(id, userData);
        if (!updatedUser) return respond(404, { message: 'User not found' });
        const { password, refreshToken, ...profile } = updatedUser;
        return respond(200, profile);
    } catch (error) {
        console.error('Error updating user:', error);
        return respond(500, { message: 'Failed to update user' });
    }
};

export const deleteUser: APIGatewayProxyHandlerV2 = async (event) => {
    const { id } = event.pathParameters || {};
    if (!id) return respond(400, { message: 'User ID is required' });
    
    try {
        // Check if user exists
        const user = await userRepository.findById(id);
        if (!user) {
            return respond(404, { message: 'User not found' });
        }
        
        // Prevent deleting the last admin
        if (user.role === UserRole.ADMIN) {
            const admins = (await userRepository.findAll()).filter(u => u.role === UserRole.ADMIN);
            if (admins.length <= 1) {
                return respond(400, { message: 'Cannot delete the last admin' });
            }
        }
        
        await userRepository.delete(id);
        return respond(200, { message: 'User deleted successfully' });
    } catch (error) {
        console.error('Error deleting user:', error);
        return respond(500, { message: 'Failed to delete user' });
    }
};

export const register: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { name, email, password } = JSON.parse(event.body || '{}');
        
        if (!name || !email || !password) {
            return respond(400, { message: 'Name, email, and password are required' });
        }

        // Check if user already exists
        const existingUser = await userRepository.findByEmail(email);
        if (existingUser) {
            return respond(409, { message: 'User with this email already exists' });
        }

        // Check if this is the first user (make them admin)
        const isFirstUser = (await userRepository.findAll()).length === 0;
        
        // Hash the password
        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Create new user
        const newUser = await userRepository.createUser({
            name,
            email,
            password: hashedPassword,
            role: isFirstUser ? UserRole.ADMIN : UserRole.AUTHOR,
            avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}`,
            bio: '',
        });

        // Don't return password hash
        const { password: _, ...userWithoutPassword } = newUser;
        return respond(201, userWithoutPassword);
    } catch (error) {
        console.error('Registration error:', error);
        return respond(500, { message: 'Failed to register user' });
    }
};

export const refreshToken: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { refreshToken: providedRefreshToken } = JSON.parse(event.body || '{}');
        if (!providedRefreshToken) {
            return respond(400, { message: 'Refresh token is required' });
        }

        const user = await userRepository.findByRefreshToken(providedRefreshToken);
        if (!user) {
            return respond(401, { message: 'Invalid refresh token' });
        }

        // Rotate refresh token
        const newRefreshToken = generateRefreshToken();
        const newAccessToken = generateToken(user.id, user.email, user.role);

        await userRepository.updateRefreshToken(user.id, newRefreshToken);

        return respond(200, {
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
                name: user.name || '',
                avatarUrl: user.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name || user.email)}`,
            },
            token: newAccessToken,
            refreshToken: newRefreshToken,
        });
    } catch (error) {
        console.error('Error refreshing token:', error);
        return respond(500, { message: 'Failed to refresh token' });
    }
};

export const createArticle: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const payload = JSON.parse(event.body || '{}');
        const actor = getAuthenticatedUser(event.headers);

        const title = typeof payload.title === 'string' ? payload.title.trim() : '';
        const summary = typeof payload.summary === 'string' ? payload.summary.trim() : '';
        const content = typeof payload.content === 'string' ? payload.content.trim() : '';
        const categoryId = typeof payload.categoryId === 'string' ? payload.categoryId.trim() : '';
        const authorId = actor?.role === UserRole.AUTHOR
            ? actor.userId
            : typeof payload.authorId === 'string' ? payload.authorId.trim() : '';
        const videoUrl = typeof payload.videoUrl === 'string' ? payload.videoUrl.trim() : '';
        const isDraft = payload.status === ArticleStatus.DRAFT;

        if (!title || !categoryId) {
            return respond(400, { message: 'title and categoryId are required' });
        }

        if (!isDraft && !videoUrl && (!summary || !content)) {
            return respond(400, { message: 'summary and content are required unless videoUrl is provided' });
        }

        const tags: string[] = Array.isArray(payload.tags)
            ? payload.tags
                .map((tag: unknown) => (typeof tag === 'string' ? tag.trim() : ''))
                .filter((tag: string) => tag.length > 0)
            : [];

        const allowedStatuses = Object.values(ArticleStatus) as string[];
        const defaultStatus = ArticleStatus.PENDING_REVIEW;
        const hasEditorialAccess = actor?.role === UserRole.ADMIN || actor?.role === UserRole.EDITOR;
        const status = (hasEditorialAccess || (actor?.role === UserRole.AUTHOR && isDraft)) && allowedStatuses.includes(payload.status)
            ? payload.status as ArticleStatus
            : defaultStatus;

        const [author, category] = await Promise.all([
            authorId ? userRepository.findById(authorId) : Promise.resolve(null),
            categoryRepository.getById(categoryId)
        ]);

        if (authorId && !author) {
            return respond(404, { message: 'Author not found' });
        }

        if (!category) {
            return respond(404, { message: 'Category not found' });
        }

        const preferredSlugSource = typeof payload.slug === 'string' && payload.slug.trim().length > 0
            ? payload.slug
            : title;
        let baseSlug = slugify(preferredSlugSource);
        if (!baseSlug) {
            baseSlug = slugify(`article-${uuidv4()}`);
        }

        let slug = baseSlug;
        let suffix = 1;
        // Ensure slug uniqueness
        while (await articleRepository.findBySlug(slug)) {
            slug = `${baseSlug}-${suffix}`;
            suffix += 1;
        }

        const coverImageUrl = typeof payload.coverImageUrl === 'string'
            ? payload.coverImageUrl.trim()
            : '';

        const imageUrls: string[] = Array.isArray(payload.imageUrls)
            ? payload.imageUrls
                .map((url: unknown) => (typeof url === 'string' ? url.trim() : ''))
                .filter((url: string) => url.length > 0)
            : [];

        const now = Date.now();
        let publishedAt: string | null = null;
        if (status === ArticleStatus.PUBLISHED || status === ArticleStatus.SCHEDULED) {
            publishedAt = payload.publishedAt ?? (status === ArticleStatus.PUBLISHED ? new Date(now).toISOString() : null);
            const dateError = validatePublicationDate(publishedAt, status, now);
            if (dateError) return respond(400, { message: dateError });
        }

        const isAdvertisement = typeof payload.isAdvertisement === 'boolean'
            ? payload.isAdvertisement
            : false;

        const isFeatured = typeof payload.isFeatured === 'boolean'
            ? payload.isFeatured
            : false;

        const article = await articleRepository.createArticle({
            title,
            slug,
            summary,
            content,
            coverImageUrl,
            imageUrls,
            authorId,
            categoryId,
            tags,
            status,
            publishedAt,
            videoUrl: videoUrl.length > 0
                ? videoUrl
                : undefined,
            isAdvertisement,
            isFeatured,
            rejectionReason: status === ArticleStatus.REJECTED && typeof payload.rejectionReason === 'string'
                ? payload.rejectionReason.trim()
                : undefined,
        });

        return respond(201, article);
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error('Error creating article:', {
            message: errorMessage,
            stack: error instanceof Error ? error.stack : undefined,
        });
        return respond(500, { message: 'Failed to create article', error: errorMessage });
    }
};

const getArticlesImpl: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const queryParams = event.queryStringParameters ?? {};
        const rawStatusParam = getAuthenticatedUser(event.headers) ? queryParams.status : undefined;
        const categoryId = queryParams.categoryId;
        const tag = queryParams.tag;
        const authorId = queryParams.authorId;
        const searchQuery = queryParams.query?.toLowerCase();
        const isFeatured = queryParams.featured === 'true';
        const parsedLimit = Number.parseInt(queryParams.limit ?? '', 10);
        const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 10;
        const lastEvaluatedKey = queryParams.lastEvaluatedKey;
        // Page-based pagination (used by the editor management list). When `page`
        // is present we return a server-sliced page + total instead of a cursor.
        const parsedPage = Number.parseInt(queryParams.page ?? '', 10);
        const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : undefined;
        const parsedPageSize = Number.parseInt(queryParams.pageSize ?? '', 10);
        const pageSize = Number.isFinite(parsedPageSize) && parsedPageSize > 0
            ? Math.min(parsedPageSize, 100)
            : 20;
        const hasIsAdvertisementParam = Object.prototype.hasOwnProperty.call(queryParams, 'isAdvertisement');
        const rawIsAdvertisement = queryParams.isAdvertisement;
        const rawSortBy = (queryParams.sortBy || '').trim();
        const sortBy = rawSortBy.toLowerCase();
        const rawSortOrder = (queryParams.sortOrder || '').trim().toLowerCase();
        const sortOrder = rawSortOrder === 'asc' ? 'asc' : 'desc';

        const parseBooleanQueryParam = (value: string | undefined): boolean => {
            if (!value) {
                return true;
            }
            const normalized = value.trim().toLowerCase();
            const falseValues = new Set(['false', '0', 'no', 'off']);
            return !falseValues.has(normalized);
        };

        // Build filter expressions (status handled separately because it may be in the key condition)
        const filterExpressions: string[] = [];
        const expressionAttributeValues: Record<string, any> = {};
        const expressionAttributeNames: Record<string, string> = {};

        const resolveStatusFilter = (
            statusParam?: string
        ): { values: string[]; applyFilter: boolean } => {
            if (!statusParam || statusParam.trim().length === 0) {
                return { values: [ArticleStatus.PUBLISHED], applyFilter: true };
            }

            const cleaned = statusParam.trim().toLowerCase();

            if (cleaned === 'all') {
                return { values: [], applyFilter: false };
            }

            const normalized = cleaned.replace(/[\s_-]+/g, ' ');

            switch (normalized) {
                case 'draft':
                case 'drafts':
                    return { values: [ArticleStatus.DRAFT], applyFilter: true };
                case 'pending review':
                case 'pending':
                case 'submitted':
                case 'awaiting review':
                    return { values: [ArticleStatus.PENDING_REVIEW], applyFilter: true };
                case 'scheduled':
                    return { values: [ArticleStatus.SCHEDULED], applyFilter: true };
                case 'published':
                case 'approved':
                case 'live':
                    return { values: [ArticleStatus.PUBLISHED], applyFilter: true };
                case 'rejected':
                case 'declined':
                case 'denied':
                    return { values: [ArticleStatus.REJECTED], applyFilter: true };
                default: {
                    const enumMatch = (Object.values(ArticleStatus) as string[]).find(
                        (status) => status.toLowerCase() === normalized
                    );
                    if (enumMatch) {
                        return resolveStatusFilter(enumMatch);
                    }
                    // Fallback to published behaviour to avoid leaking unpublished content
                    return { values: [ArticleStatus.PUBLISHED], applyFilter: true };
                }
            }
        };

        const { values: resolvedStatuses, applyFilter: shouldFilterByStatus } = resolveStatusFilter(rawStatusParam);

        const wantsCreatedSort = !rawSortBy || sortBy === 'createdat';
        const wantsPublishedSort = sortBy === 'publishedat';

        if (categoryId) {
            const statusValue = resolvedStatuses[0] || ArticleStatus.PUBLISHED;
            const decodedKey = lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined;

            try {
                const params = { categoryId, status: statusValue, limit, lastKey: decodedKey };
                const { items, lastEvaluatedKey: newKey } = wantsPublishedSort
                    ? await articleRepository.queryByCategoryPublished({ ...params, ascending: sortOrder === 'asc' })
                    : await articleRepository.queryByCategoryCreated(params);

                return respond(200, {
                    items,
                    total: items.length,
                    lastEvaluatedKey: newKey ? encodeURIComponent(JSON.stringify(newKey)) : undefined,
                    hasMore: Boolean(newKey),
                });
            } catch (err) {
                console.error("Category Query Failed:", err);
                return respond(500, { message: "Failed to load category feed" });
            }
        }

        // --- Editor management list: page-based, newest-first, server-side search ---
        // When `page` is provided with createdAt ordering and no category, read the
        // full ordered set from the all-created-index (server-side, ~1s), apply the
        // status/search/other filters in memory, then return only the requested
        // page plus the total. The browser downloads one small page instead of the
        // whole table.
        if (page !== undefined && wantsCreatedSort && !categoryId) {
            try {
                const all: ArticleModel[] = [];
                let pageKey: Record<string, any> | undefined =
                    lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined;
                do {
                    const { items, lastEvaluatedKey: nextKey } = await articleRepository.queryByCreatedAllStatuses({
                        limit: 1000,
                        lastKey: pageKey,
                    });
                    all.push(...items);
                    pageKey = nextKey;
                } while (pageKey);

                let filtered = all;
                if (shouldFilterByStatus && resolvedStatuses.length > 0) {
                    const allowed = new Set(resolvedStatuses);
                    filtered = filtered.filter((a) => allowed.has(a.status));
                }
                if (authorId) filtered = filtered.filter((a) => a.authorId === authorId);
                if (isFeatured) filtered = filtered.filter((a) => a.isFeatured === true);
                if (hasIsAdvertisementParam) {
                    const boolVal = parseBooleanQueryParam(rawIsAdvertisement);
                    filtered = filtered.filter((a) => a.isAdvertisement === boolVal);
                }
                if (tag) filtered = filtered.filter((a) => Array.isArray(a.tags) && a.tags.includes(tag));
                if (searchQuery) {
                    filtered = filtered.filter((a) =>
                        a.title.toLowerCase().includes(searchQuery) ||
                        (a.summary?.toLowerCase() || '').includes(searchQuery)
                    );
                }

                const total = filtered.length;
                const totalPages = Math.max(1, Math.ceil(total / pageSize));
                const start = (page - 1) * pageSize;
                const pageItems = filtered.slice(start, start + pageSize);

                return respond(200, {
                    items: pageItems,
                    total,
                    page,
                    pageSize,
                    totalPages,
                    hasMore: start + pageSize < total,
                });
            } catch (error) {
                console.warn('managed page query failed, falling back', {
                    error: error instanceof Error ? error.message : error,
                });
            }
        }

        const canUsePublishedIndex =
            wantsPublishedSort &&
            resolvedStatuses.length === 1;

        const canUseCreatedIndex =
            wantsCreatedSort &&
            resolvedStatuses.length === 1;

        if (canUsePublishedIndex) {
            try {
                const statusValue = resolvedStatuses[0];
                const decodedKey = lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined;
                const { items, lastEvaluatedKey: newLastEvaluatedKey } = await articleRepository.queryByPublished({
                    status: statusValue,
                    limit,
                    lastKey: decodedKey,
                    ascending: sortOrder === 'asc',
                });

                let filteredItems = items;
                if (categoryId) filteredItems = filteredItems.filter(item => item.categoryId === categoryId);
                if (authorId) filteredItems = filteredItems.filter(item => item.authorId === authorId);
                if (isFeatured) filteredItems = filteredItems.filter(item => item.isFeatured === true);
                if (hasIsAdvertisementParam) {
                    const boolVal = parseBooleanQueryParam(rawIsAdvertisement);
                    filteredItems = filteredItems.filter(item => item.isAdvertisement === boolVal);
                }
                if (tag) filteredItems = filteredItems.filter(item => Array.isArray(item.tags) && item.tags.includes(tag));
                if (searchQuery) {
                    filteredItems = filteredItems.filter(article =>
                        article.title.toLowerCase().includes(searchQuery) ||
                        (article.summary?.toLowerCase() || '').includes(searchQuery) ||
                        (article.content?.toLowerCase() || '').includes(searchQuery)
                    );
                }

                return respond(200, {
                    items: filteredItems,
                    total: filteredItems.length,
                    lastEvaluatedKey: newLastEvaluatedKey
                        ? encodeURIComponent(JSON.stringify(newLastEvaluatedKey))
                        : undefined,
                    hasMore: Boolean(newLastEvaluatedKey),
                });
            } catch (error) {
                console.warn('publishedAt-index query failed, falling back to full scan', {
                    error: error instanceof Error ? error.message : error,
                });
            }
        }

        if (!canUseCreatedIndex && shouldFilterByStatus && resolvedStatuses.length > 0) {
            expressionAttributeNames['#status'] = 'status';

            const dedupedStatuses = Array.from(new Set(resolvedStatuses));
            if (dedupedStatuses.length === 1) {
                filterExpressions.push('#status = :status0');
                expressionAttributeValues[':status0'] = dedupedStatuses[0];
            } else {
                const placeholders = dedupedStatuses.map((_, index) => `:status${index}`);
                filterExpressions.push(`#status IN (${placeholders.join(', ')})`);
                dedupedStatuses.forEach((statusValue, index) => {
                    expressionAttributeValues[`:status${index}`] = statusValue;
                });
            }
        }

        if (categoryId) {
            filterExpressions.push('categoryId = :categoryId');
            expressionAttributeValues[':categoryId'] = categoryId;
        }
        
        if (isFeatured) {
            filterExpressions.push('isFeatured = :isFeatured');
            expressionAttributeValues[':isFeatured'] = true;
        }
        
        if (authorId) {
            filterExpressions.push('authorId = :authorId');
            expressionAttributeValues[':authorId'] = authorId;
        }

        if (hasIsAdvertisementParam) {
            filterExpressions.push('isAdvertisement = :isAdvertisement');
            expressionAttributeValues[':isAdvertisement'] = parseBooleanQueryParam(rawIsAdvertisement);
        }

        if (tag) {
            filterExpressions.push('contains(tags, :tag)');
            expressionAttributeValues[':tag'] = tag;
        }

        const filterExpressionJoined = filterExpressions.filter(Boolean).join(' AND ');
        const filterExpressionToUse = filterExpressionJoined || undefined;
        const filterValuesToUse = filterExpressionToUse ? expressionAttributeValues : undefined;
        const filterNamesToUse = filterExpressionToUse ? expressionAttributeNames : undefined;

        if (canUseCreatedIndex) {
            try {
                const statusValue = resolvedStatuses[0];
                const decodedKey = lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined;
                const { items, lastEvaluatedKey: newLastEvaluatedKey } = await articleRepository.queryByCreated({
                    status: statusValue,
                    limit,
                    lastKey: decodedKey,
                    filterExpression: filterExpressionToUse,
                    expressionAttributeValues: filterValuesToUse,
                    expressionAttributeNames: filterNamesToUse,
                });

                // Apply additional filters client-side if Dynamo query filters were not used
                let filteredItems = items;
                if (categoryId) filteredItems = filteredItems.filter(item => item.categoryId === categoryId);
                if (authorId) filteredItems = filteredItems.filter(item => item.authorId === authorId);
                if (isFeatured) filteredItems = filteredItems.filter(item => item.isFeatured === true);
                if (hasIsAdvertisementParam) {
                    const boolVal = parseBooleanQueryParam(rawIsAdvertisement);
                    filteredItems = filteredItems.filter(item => item.isAdvertisement === boolVal);
                }
                if (tag) filteredItems = filteredItems.filter(item => Array.isArray(item.tags) && item.tags.includes(tag));
                if (searchQuery) {
                    filteredItems = filteredItems.filter(article =>
                        article.title.toLowerCase().includes(searchQuery) ||
                        (article.summary?.toLowerCase() || '').includes(searchQuery) ||
                        (article.content?.toLowerCase() || '').includes(searchQuery)
                    );
                }

                return respond(200, {
                    items: filteredItems,
                    total: filteredItems.length,
                    lastEvaluatedKey: newLastEvaluatedKey
                        ? encodeURIComponent(JSON.stringify(newLastEvaluatedKey))
                        : undefined,
                    hasMore: Boolean(newLastEvaluatedKey),
                });
            } catch (error) {
                console.warn('createdAt-index query failed, falling back to full scan', {
                    error: error instanceof Error ? error.message : error,
                });
            }
        }

        // status=all + newest-first: use the single-partition all-created-index so
        // we get a correct global ordering with real pagination, instead of an
        // unordered full-table scan. Other filters (author/featured/ad/tag) ride
        // along as a DynamoDB filter expression; search stays client-side.
        const canUseAllCreatedIndex =
            !shouldFilterByStatus &&
            wantsCreatedSort &&
            !categoryId;

        if (canUseAllCreatedIndex) {
            try {
                const decodedKey = lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined;
                const { items, lastEvaluatedKey: newLastEvaluatedKey } = await articleRepository.queryByCreatedAllStatuses({
                    limit,
                    lastKey: decodedKey,
                    filterExpression: filterExpressionToUse,
                    expressionAttributeValues: filterValuesToUse,
                    expressionAttributeNames: filterNamesToUse,
                });

                let filteredItems = items;
                if (searchQuery) {
                    filteredItems = filteredItems.filter(article =>
                        article.title.toLowerCase().includes(searchQuery) ||
                        (article.summary?.toLowerCase() || '').includes(searchQuery) ||
                        (article.content?.toLowerCase() || '').includes(searchQuery)
                    );
                }

                return respond(200, {
                    items: filteredItems,
                    total: filteredItems.length,
                    lastEvaluatedKey: newLastEvaluatedKey
                        ? encodeURIComponent(JSON.stringify(newLastEvaluatedKey))
                        : undefined,
                    hasMore: Boolean(newLastEvaluatedKey),
                });
            } catch (error) {
                console.warn('all-created-index query failed, falling back to full scan', {
                    error: error instanceof Error ? error.message : error,
                });
            }
        }

        const canUseCategoryIndex =
            wantsCreatedSort &&
            Boolean(categoryId) &&
            resolvedStatuses.length === 1;

        if (canUseCategoryIndex && categoryId) {
            try {
                const statusValue = resolvedStatuses[0];
                const decodedKey = lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined;

                // Keep fetching until we have enough items after filters, so drafts/pending
                // don't push published items off the first page.
                let aggregated: ArticleModel[] = [];
                let pageKey: Record<string, any> | undefined = decodedKey;
                let iterations = 0;
                const maxIterations = 5; // safety guard to avoid runaway loops

                while (aggregated.length < limit && iterations < maxIterations) {
                    const { items, lastEvaluatedKey: newLastEvaluatedKey } = await articleRepository.queryByCategoryCreated({
                        categoryId,
                        status: statusValue,
                        isFeatured: isFeatured || undefined,
                        isAdvertisement: hasIsAdvertisementParam ? parseBooleanQueryParam(rawIsAdvertisement) : undefined,
                        limit,
                        lastKey: pageKey,
                        filterExpression: filterExpressionToUse,
                        expressionAttributeValues: filterValuesToUse,
                        expressionAttributeNames: filterNamesToUse,
                    });

                    let filteredItems = items;
                    if (authorId) filteredItems = filteredItems.filter(item => item.authorId === authorId);
                    if (isFeatured) filteredItems = filteredItems.filter(item => item.isFeatured === true);
                    if (hasIsAdvertisementParam) {
                        const boolVal = parseBooleanQueryParam(rawIsAdvertisement);
                        filteredItems = filteredItems.filter(item => item.isAdvertisement === boolVal);
                    }
                    if (tag) filteredItems = filteredItems.filter(item => Array.isArray(item.tags) && item.tags.includes(tag));
                    if (searchQuery) {
                        filteredItems = filteredItems.filter(article =>
                            article.title.toLowerCase().includes(searchQuery) ||
                            (article.summary?.toLowerCase() || '').includes(searchQuery) ||
                            (article.content?.toLowerCase() || '').includes(searchQuery)
                        );
                    }

                    const remaining = Math.max(0, limit - aggregated.length);
                    aggregated = aggregated.concat(filteredItems.slice(0, remaining));

                    pageKey = newLastEvaluatedKey;
                    iterations += 1;

                    if (!pageKey || aggregated.length >= limit) {
                        break;
                    }
                }

                return respond(200, {
                    items: aggregated,
                    total: aggregated.length,
                    lastEvaluatedKey: pageKey
                        ? encodeURIComponent(JSON.stringify(pageKey))
                        : undefined,
                    hasMore: Boolean(pageKey),
                });
            } catch (error) {
                console.warn('category-index query failed, falling back to full scan', {
                    error: error instanceof Error ? error.message : error,
                });
            }
        }

        if (shouldFilterByStatus && resolvedStatuses.length > 0 && !filterExpressions.some(expr => expr.includes('#status'))) {
            expressionAttributeNames['#status'] = 'status';
            const dedupedStatuses = Array.from(new Set(resolvedStatuses));
            if (dedupedStatuses.length === 1) {
                filterExpressions.push('#status = :status0');
                expressionAttributeValues[':status0'] = dedupedStatuses[0];
            } else {
                const placeholders = dedupedStatuses.map((_, index) => `:status${index}`);
                filterExpressions.push(`#status IN (${placeholders.join(', ')})`);
                dedupedStatuses.forEach((statusValue, index) => {
                    expressionAttributeValues[`:status${index}`] = statusValue;
                });
            }
        }

        const scanFilterExpressionJoined = filterExpressions.filter(Boolean).join(' AND ');
        const scanFilterValues = scanFilterExpressionJoined ? expressionAttributeValues : undefined;
        const scanFilterNames = scanFilterExpressionJoined ? expressionAttributeNames : undefined;

        const { items, lastEvaluatedKey: newLastEvaluatedKey } = await articleRepository.scan({
            filterExpression: scanFilterExpressionJoined || undefined,
            expressionAttributeNames: scanFilterNames,
            expressionAttributeValues: scanFilterValues,
            limit,
            lastEvaluatedKey: lastEvaluatedKey ? JSON.parse(decodeURIComponent(lastEvaluatedKey)) : undefined
        });

        // Apply search query filter if provided
        let filteredItems = items;
        if (searchQuery) {
            filteredItems = items.filter(article => 
                article.title.toLowerCase().includes(searchQuery) || 
                (article.summary?.toLowerCase() || '').includes(searchQuery) ||
                (article.content?.toLowerCase() || '').includes(searchQuery)
            );
        }

        // When we fall back to scans (or category index fails), Dynamo does not guarantee order.
        if (wantsCreatedSort || wantsPublishedSort) {
            const direction = sortOrder === 'asc' ? 1 : -1;
            const toTs = (value?: string | null) => {
                const ts = value ? Date.parse(value) : NaN;
                return Number.isFinite(ts) ? ts : 0;
            };
            if (wantsPublishedSort) {
                filteredItems = filteredItems.sort((a, b) => (toTs(a.publishedAt) - toTs(b.publishedAt)) * direction);
            } else {
                filteredItems = filteredItems.sort((a, b) => (toTs(a.createdAt) - toTs(b.createdAt)) * direction);
            }
        }

        const response: any = {
            items: filteredItems,
            total: filteredItems.length, // Note: This is just the count of the current page
        };

        if (newLastEvaluatedKey) {
            response.lastEvaluatedKey = encodeURIComponent(JSON.stringify(newLastEvaluatedKey));
            response.hasMore = true;
        }

        return respond(200, response);
    } catch (error) {
        console.error('Error fetching articles:', error);
        return respond(500, { message: 'Failed to fetch articles' });
    }
};

export const getArticles: APIGatewayProxyHandlerV2 = async (event, context, callback) => {
    const result = await getArticlesImpl(event, context, callback);
    return result && typeof result === 'object' && 'statusCode' in result
        ? withPublicCache(event, result as any)
        : result;
};

export const getArticleById: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { id } = event.pathParameters || {};
        if (!id) return respond(400, { message: 'Article ID is required' });
        
        const article = await articleRepository.getById(id);
        if (!article || (article.status !== ArticleStatus.PUBLISHED && !getAuthenticatedUser(event.headers))) {
            return respond(404, { message: 'Article not found' });
        }

        return withPublicCache(event, respond(200, article));
    } catch (error) {
        console.error('Error getting article by ID:', error);
        return respond(500, { message: 'Internal server error' });
    }
};

export const getArticleBySlug: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { slug } = event.pathParameters || {};
        if (!slug) return respond(400, { message: 'Article slug is required' });
        
        const article = await articleRepository.findBySlug(slug);
        if (!article || (article.status !== ArticleStatus.PUBLISHED && !getAuthenticatedUser(event.headers))) {
            return respond(404, { message: 'Article not found' });
        }

        return withPublicCache(event, respond(200, article));
    } catch (error) {
        console.error('Error getting article by slug:', error);
        return respond(500, { message: 'Internal server error' });
    }
};

export const getArticleSharePreview: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const slug = event.pathParameters?.slug;
        const baseHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
        if (!slug) {
            return {
                statusCode: 400,
                headers: baseHeaders,
                body: '<!doctype html><html><body>Missing slug</body></html>',
            };
        }

        const article = await articleRepository.findBySlug(slug);

        if (!article || article.status !== ArticleStatus.PUBLISHED) {
            return {
                statusCode: 404,
                headers: baseHeaders,
                body: '<!doctype html><html><body>Article not found</body></html>',
            };
        }

        const siteOrigin = getSiteOrigin();
        const articleUrl = `${siteOrigin}/article/${article.slug}`;
        const previewImage = getYouTubeThumbnailUrl(article.videoUrl) || toAbsoluteUrl(article.coverImageUrl || article.imageUrls?.[0], siteOrigin);
        const descriptionSource = article.summary || toPlainText(article.content, article.title);
        const description = descriptionSource.slice(0, 240);
        const userAgent = event.headers?.['user-agent'] || event.headers?.['User-Agent'] || '';
        const isCrawler = /facebookexternalhit|facebot|slackbot|twitterbot|whatsapp|LinkedInBot|crawler|bot|spider/i.test(userAgent);
        // Keep OG tags static; only redirect humans so crawlers don't miss meta tags.
        const metaRefresh = isCrawler ? '' : `<meta http-equiv="refresh" content="0;url=${escapeHtml(articleUrl)}" />`;
        const scriptRedirect = isCrawler ? '' : `  <script>
    try { window.location.replace("${escapeHtml(articleUrl)}"); } catch (e) {}
  </script>`;

        let authorName = '';
        if (article.authorId) {
            try {
                const author = await userRepository.getById(article.authorId);
                authorName = author?.name || '';
            } catch {
                authorName = '';
            }
        }

        const publishedTime = article.publishedAt || article.createdAt || '';
        const modifiedTime = article.updatedAt || publishedTime;

        const jsonLd = JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'NewsArticle',
            mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
            headline: article.title.slice(0, 110),
            description,
            ...(previewImage ? { image: [previewImage] } : {}),
            datePublished: publishedTime,
            dateModified: modifiedTime,
            inLanguage: 'ta',
            ...(authorName ? { author: [{ '@type': 'Person', name: authorName }] } : {}),
            publisher: {
                '@type': 'Organization',
                name: 'Star Light Lanka Media',
                url: siteOrigin,
                logo: { '@type': 'ImageObject', url: `${siteOrigin}/logo.jpg` },
            },
            ...(article.tags?.length ? { keywords: article.tags.join(', ') } : {}),
        }).replace(/</g, '\\u003c');

        const articleTags = (article.tags || [])
            .map(tag => `  <meta property="article:tag" content="${escapeHtml(tag)}" />`)
            .join('\n');

        // Search crawlers get the full article body server-rendered (dynamic
        // rendering), so indexing does not depend on JS execution.
        const articleBody = isCrawler ? `
  <article>
    <h1>${escapeHtml(article.title)}</h1>
    ${article.summary ? `<p><em>${escapeHtml(article.summary)}</em></p>` : ''}
    ${previewImage ? `<img src="${escapeHtml(previewImage)}" alt="${escapeHtml(article.title)}" style="max-width:100%;height:auto;" />` : ''}
    <div>${article.content || ''}</div>
  </article>
  <p><a href="${escapeHtml(articleUrl)}">${escapeHtml(article.title)}</a></p>` : `
  <div class="container">
    <h1>Continue to article</h1>
    <p><a href="${escapeHtml(articleUrl)}">Open the full article</a></p>
  </div>`;

        const html = `<!doctype html>
<html lang="ta">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(article.title)} | Star Light Lanka Media</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(articleUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:locale" content="ta_LK" />
  <meta property="og:title" content="${escapeHtml(article.title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(articleUrl)}" />
  ${previewImage ? `<meta property="og:image" content="${escapeHtml(previewImage)}" />` : ''}
  ${previewImage ? `<meta property="og:image:secure_url" content="${escapeHtml(previewImage)}" />` : ''}
  <meta property="og:site_name" content="Star Light Lanka Media" />
  ${publishedTime ? `<meta property="article:published_time" content="${escapeHtml(publishedTime)}" />` : ''}
  ${modifiedTime ? `<meta property="article:modified_time" content="${escapeHtml(modifiedTime)}" />` : ''}
${articleTags}
  <meta name="twitter:card" content="${previewImage ? 'summary_large_image' : 'summary'}" />
  <meta name="twitter:title" content="${escapeHtml(article.title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  ${previewImage ? `<meta name="twitter:image" content="${escapeHtml(previewImage)}" />` : ''}
  <script type="application/ld+json">${jsonLd}</script>
  ${metaRefresh}
  <style>
    body { font-family: 'Noto Sans Tamil', Arial, sans-serif; margin: 2rem; color: #111; }
    .container { max-width: 640px; margin: 0 auto; text-align: center; }
    article { max-width: 720px; margin: 0 auto; }
    a { color: #1a237e; text-decoration: none; }
  </style>
</head>
<body>${articleBody}
  ${scriptRedirect}
</body>
</html>`;

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'public, max-age=300',
            },
            body: html,
        };
    } catch (error) {
        console.error('Error generating share preview:', error);
        return {
            statusCode: 500,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            body: '<!doctype html><html><body>Failed to generate share preview</body></html>',
        };
    }
};

// ---------------------------------------------------------------------------
// Sitemaps
// ---------------------------------------------------------------------------

const SITEMAP_STATIC_PATHS = [
    '/',
    '/trending',
    '/ads',
    '/about',
    '/contact',
    '/advertise',
    '/editorial-policy',
    '/subscribe',
    '/privacy',
    '/terms',
];

const SITEMAP_MAX_URLS = 5000;

const fetchAllPublishedArticles = async (maxItems: number = SITEMAP_MAX_URLS): Promise<ArticleModel[]> => {
    const items: ArticleModel[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
        const page = await articleRepository.queryByPublished({ limit: 500, lastKey });
        items.push(...(page.items as ArticleModel[]));
        lastKey = page.lastEvaluatedKey;
    } while (lastKey && items.length < maxItems);
    return items.slice(0, maxItems);
};

const toW3CDate = (value?: string | null): string => {
    if (!value) return '';
    const ts = Date.parse(value);
    return Number.isFinite(ts) ? new Date(ts).toISOString() : '';
};

const xmlResponse = (body: string) => ({
    statusCode: 200,
    headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600',
    },
    body,
});

export const getSitemap: APIGatewayProxyHandlerV2 = async () => {
    try {
        const siteOrigin = getSiteOrigin();
        const [articles, categoriesResult] = await Promise.all([
            fetchAllPublishedArticles(),
            categoryRepository.scan({}),
        ]);

        const urls: string[] = [];
        const addUrl = (loc: string, lastmod?: string, changefreq?: string, priority?: string) => {
            urls.push(
                '  <url>\n' +
                `    <loc>${escapeHtml(loc)}</loc>\n` +
                (lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : '') +
                (changefreq ? `    <changefreq>${changefreq}</changefreq>\n` : '') +
                (priority ? `    <priority>${priority}</priority>\n` : '') +
                '  </url>'
            );
        };

        const newestArticleDate = toW3CDate(articles[0]?.publishedAt || articles[0]?.updatedAt);
        addUrl(`${siteOrigin}/`, newestArticleDate, 'hourly', '1.0');
        SITEMAP_STATIC_PATHS.filter(p => p !== '/').forEach(path => {
            addUrl(`${siteOrigin}${path}`, undefined, 'weekly', '0.5');
        });

        categoriesResult.items.forEach((category: any) => {
            if (category?.slug) {
                addUrl(`${siteOrigin}/category/${category.slug}`, newestArticleDate, 'hourly', '0.8');
            }
        });

        articles.forEach(article => {
            if (!article?.slug) return;
            const lastmod = toW3CDate(article.updatedAt || article.publishedAt);
            addUrl(`${siteOrigin}/article/${encodeURIComponent(article.slug)}`, lastmod, undefined, '0.7');
        });

        const xml =
            '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            urls.join('\n') +
            '\n</urlset>\n';

        return xmlResponse(xml);
    } catch (error) {
        console.error('Error generating sitemap:', error);
        return { statusCode: 500, headers: { 'Content-Type': 'text/plain' }, body: 'Failed to generate sitemap' };
    }
};

// Google News sitemap: only articles published in the last 48 hours (Google's window).
export const getNewsSitemap: APIGatewayProxyHandlerV2 = async () => {
    try {
        const siteOrigin = getSiteOrigin();
        const cutoff = Date.now() - 48 * 60 * 60 * 1000;
        const allArticles = await fetchAllPublishedArticles(1000);
        const newsArticles = allArticles.filter(article => {
            if (article.isAdvertisement) return false;
            const ts = article.publishedAt ? Date.parse(article.publishedAt) : NaN;
            return Number.isFinite(ts) && ts >= cutoff;
        });

        let entries = newsArticles.map(article =>
            '  <url>\n' +
            `    <loc>${escapeHtml(`${siteOrigin}/article/${encodeURIComponent(article.slug)}`)}</loc>\n` +
            '    <news:news>\n' +
            '      <news:publication>\n' +
            '        <news:name>Star Light Lanka Media</news:name>\n' +
            '        <news:language>ta</news:language>\n' +
            '      </news:publication>\n' +
            `      <news:publication_date>${toW3CDate(article.publishedAt)}</news:publication_date>\n` +
            `      <news:title>${escapeHtml(article.title)}</news:title>\n` +
            '    </news:news>\n' +
            '  </url>'
        );

        // A urlset with zero <url> children is invalid to Search Console
        // ("Missing XML tag: url"). During quiet publishing periods, fall back
        // to the latest articles as plain entries — no news: markup, so Google
        // won't flag them as too old for the 48-hour News window.
        if (entries.length === 0) {
            const fallback = allArticles.filter(a => !a.isAdvertisement).slice(0, 5);
            entries = fallback.map(article =>
                '  <url>\n' +
                `    <loc>${escapeHtml(`${siteOrigin}/article/${encodeURIComponent(article.slug)}`)}</loc>\n` +
                `    <lastmod>${toW3CDate(article.updatedAt || article.publishedAt)}</lastmod>\n` +
                '  </url>'
            );
            if (entries.length === 0) {
                entries = [`  <url>\n    <loc>${escapeHtml(`${siteOrigin}/`)}</loc>\n  </url>`];
            }
        }

        const xml =
            '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n' +
            '        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n' +
            entries.join('\n') +
            '\n</urlset>\n';

        return xmlResponse(xml);
    } catch (error) {
        console.error('Error generating news sitemap:', error);
        return { statusCode: 500, headers: { 'Content-Type': 'text/plain' }, body: 'Failed to generate news sitemap' };
    }
};


export const updateArticle: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { id } = event.pathParameters || {};
        if (!id) return respond(400, { message: 'Article ID is required' });
        
        const articleData = JSON.parse(event.body || '{}');
        const actor = getAuthenticatedUser(event.headers);
        if (!actor) return respond(401, { message: 'Authentication required' });
        const now = Date.now();
        if (Object.prototype.hasOwnProperty.call(articleData, 'publishedAt')) {
            if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.EDITOR) {
                return respond(403, { message: 'Only editors and admins can set publication dates.' });
            }
            if (articleData.status !== ArticleStatus.PUBLISHED && articleData.status !== ArticleStatus.SCHEDULED) {
                return respond(400, { message: 'Choose whether to publish or schedule the article.' });
            }
            const dateError = validatePublicationDate(articleData.publishedAt, articleData.status, now);
            if (dateError) return respond(400, { message: dateError });
        }
        if (actor.role === UserRole.AUTHOR) {
            const article = await articleRepository.getById(id);
            if (!article) return respond(404, { message: 'Article not found' });
            if (article.authorId !== actor.userId || article.status === ArticleStatus.PUBLISHED) {
                return respond(403, { message: 'You cannot edit this article' });
            }
            const keepDraft = article.status === ArticleStatus.DRAFT && articleData.status === ArticleStatus.DRAFT;
            for (const field of Object.keys(articleData)) {
                if (!['title', 'summary', 'content', 'categoryId', 'tags', 'coverImageUrl', 'imageUrls', 'videoUrl'].includes(field)) {
                    delete articleData[field];
                }
            }
            articleData.status = keepDraft ? ArticleStatus.DRAFT : ArticleStatus.PENDING_REVIEW;
            if (!keepDraft && !(articleData.videoUrl ?? article.videoUrl) &&
                (!(articleData.summary ?? article.summary)?.trim() || !(articleData.content ?? article.content)?.trim())) {
                return respond(400, { message: 'Summary and content are required unless a video is provided.' });
            }
        }
        if (articleData.status === ArticleStatus.PUBLISHED && articleData.publishedAt === undefined) {
            const existing = await articleRepository.getById(id);
            if (!existing) return respond(404, { message: 'Article not found' });
            if (existing.status !== ArticleStatus.PUBLISHED || !existing.publishedAt) {
                articleData.publishedAt = new Date(now).toISOString();
            }
        }
        const updates = {
            ...articleData,
            updatedAt: new Date(now).toISOString()
        };
        
        const updatedArticle = await articleRepository.update(id, updates);
        if (!updatedArticle) return respond(404, { message: 'Article not found' });
        
        return respond(200, updatedArticle);
    } catch (error) {
        console.error('Error updating article:', error);
        return respond(500, { message: 'Failed to update article' });
    }
};

export const deleteArticle: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { id } = event.pathParameters || {};
        if (!id) {
            return respond(400, { message: 'Article ID is required' });
        }

        const existingArticle = await articleRepository.getById(id);
        if (!existingArticle) {
            return respond(404, { message: 'Article not found' });
        }

        const deleted = await articleRepository.delete(id);
        if (!deleted) {
            return respond(500, { message: 'Failed to delete article' });
        }

        const cleanupWarnings: string[] = [];

        await Promise.all([
            (async () => {
                try {
                    const relatedComments = await commentRepository.scan({
                        filterExpression: 'articleId = :articleId',
                        expressionAttributeValues: { ':articleId': id }
                    });

                    if (relatedComments.items.length > 0) {
                        await Promise.allSettled(
                            relatedComments.items.map((comment) => commentRepository.delete(comment.id))
                        );
                    }
                } catch (error) {
                    console.warn('Failed to clean up comments for deleted article', { articleId: id, error });
                    cleanupWarnings.push('Comments cleanup failed');
                }
            })(),
            (async () => {
                try {
                    const relatedNotifications = await notificationRepository.scan({
                        filterExpression: 'articleId = :articleId',
                        expressionAttributeValues: { ':articleId': id }
                    });

                    if (relatedNotifications.items.length > 0) {
                        await Promise.allSettled(
                            relatedNotifications.items.map((notification) => notificationRepository.delete(notification.id))
                        );
                    }
                } catch (error) {
                    console.warn('Failed to clean up notifications for deleted article', { articleId: id, error });
                    cleanupWarnings.push('Notifications cleanup failed');
                }
            })()
        ]);

        return respond(200, {
            message: 'Article deleted successfully',
            ...(cleanupWarnings.length > 0 ? { warnings: cleanupWarnings } : {})
        });
    } catch (error) {
        console.error('Error deleting article:', error);
        return respond(500, { message: 'Failed to delete article' });
    }
};

// Runs on an EventBridge schedule (see serverless.yml) rather than an HTTP
// route: flips SCHEDULED articles over to PUBLISHED once their publishedAt
// time has arrived.
export const publishScheduledArticles = async (): Promise<{ published: number }> => {
    const nowIso = new Date().toISOString();

    try {
        const due = await articleRepository.queryDueScheduled(nowIso);

        await Promise.all(
            due.map((article) =>
                articleRepository.update(article.id, {
                    status: ArticleStatus.PUBLISHED,
                    updatedAt: nowIso,
                })
            )
        );

        if (due.length > 0) {
            console.log(`Published ${due.length} scheduled article(s)`, {
                articleIds: due.map((article) => article.id),
            });
        }

        return { published: due.length };
    } catch (error) {
        console.error('Error publishing scheduled articles:', error);
        throw error;
    }
};

export const updateArticleStatus: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { id } = event.pathParameters || {};
        if (!id) return respond(400, { message: 'Article ID is required' });
        
        const { status, reason } = JSON.parse(event.body || '{}');
        const allowedStatuses = new Set(Object.values(ArticleStatus));
        if (!status || !allowedStatuses.has(status)) {
            return respond(400, { message: 'Invalid status value' });
        }

        const existing = await articleRepository.getById(id);
        if (!existing) return respond(404, { message: 'Article not found' });

        const nowIso = new Date().toISOString();
        const updates: Partial<Article> = {
            status,
            updatedAt: nowIso,
            // Ensure createdAt is always populated for the createdAt-index
            createdAt: existing.createdAt || nowIso,
        };

        if (status === ArticleStatus.PUBLISHED && !existing.publishedAt) {
            updates.publishedAt = nowIso;
        }

        if (status === ArticleStatus.REJECTED && typeof reason === 'string' && reason.trim().length > 0) {
            updates.rejectionReason = reason.trim();
        }

        const updatedArticle = await articleRepository.update(id, updates);
        if (!updatedArticle) return respond(404, { message: 'Article not found' });
        
        return respond(200, updatedArticle);
    } catch (error) {
        console.error('Error updating article status:', error);
        return respond(500, { message: 'Failed to update article status' });
    }
};

export const updateFeaturedStatus: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { updates } = JSON.parse(event.body || '{}');
        if (!updates || !Array.isArray(updates)) {
            return respond(400, { message: 'Invalid update format' });
        }

        await Promise.all(updates.map(async (update: { articleId: string, isFeatured: boolean }) => {
            await articleRepository.update(update.articleId, { isFeatured: update.isFeatured });
        }));

        return respond(204, null);
    } catch (error) {
        console.error('Error updating featured status:', error);
        return respond(500, { message: 'Failed to update featured status' });
    }
};

// --- CATEGORIES ---
const isValidHeaderOrder = (value: unknown): value is number | null =>
    value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0);

export const getCategories: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { view, showInHeader: showInHeaderParam } = event.queryStringParameters ?? {};
        const { items } = await categoryRepository.scan({ consistentRead: view === 'admin' });

        const normalizedParam = typeof showInHeaderParam === 'string'
            ? showInHeaderParam.trim().toLowerCase()
            : undefined;

        const filterValue = normalizedParam === 'true'
            ? true
            : normalizedParam === 'false'
                ? false
                : undefined;

        const categories = filterValue === undefined
            ? items
            : items.filter(category => (category.showInHeader ?? true) === filterValue);

        const response = respond(200, categories);
        if (view === 'admin') {
            response.headers['Cache-Control'] = 'no-store';
            return response;
        }
        const cacheControl = view === 'header'
            ? 'public, max-age=0, s-maxage=30, must-revalidate'
            : 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600';
        return withPublicCache(event, response, cacheControl);
    } catch (error) {
        console.error('Error fetching categories:', error);
        return respond(500, { message: 'Failed to fetch categories' });
    }
};

export const createCategory: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const payload = JSON.parse(event.body || '{}');
        const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
        const rawSlug = typeof payload.slug === 'string' ? payload.slug.trim() : '';
        const description = typeof payload.description === 'string'
            ? payload.description.trim()
            : undefined;
        const { headerOrder } = payload;
        if (headerOrder !== undefined && !isValidHeaderOrder(headerOrder)) {
            return respond(400, { message: 'Header order must be a positive whole number or null' });
        }

        let showInHeader = true;
        const { provided: parentProvided, value: normalizedParentValue } = normalizeParentCategoryId(payload.parentCategoryId);

        if (typeof payload.showInHeader === 'boolean') {
            showInHeader = payload.showInHeader;
        } else if (typeof payload.showInHeader === 'string') {
            const normalized = payload.showInHeader.trim().toLowerCase();
            if (normalized === 'true') {
                showInHeader = true;
            } else if (normalized === 'false') {
                showInHeader = false;
            }
        }

        if (!rawName || !rawSlug) {
            return respond(400, { message: 'Category name and slug are required' });
        }

        const name = rawName;
        const slug = rawSlug.toLowerCase();

        const [existingByName, existingBySlug] = await Promise.all([
            categoryRepository.findByName(name),
            categoryRepository.findBySlug(slug),
        ]);

        if (existingByName) {
            return respond(409, { message: 'A category with this name already exists' });
        }

        if (existingBySlug) {
            return respond(409, { message: 'A category with this slug already exists' });
        }

        if (normalizedParentValue) {
            const parentCategory = await categoryRepository.getById(normalizedParentValue);
            if (!parentCategory) {
                return respond(400, { message: 'Parent category not found' });
            }
        }

        const timestamp = new Date().toISOString();
        const newCategory: Category = {
            id: uuidv4(),
            name,
            slug,
            description,
            showInHeader,
            ...(headerOrder !== undefined ? { headerOrder } : {}),
            ...(parentProvided ? { parentCategoryId: normalizedParentValue ?? null } : { parentCategoryId: null }),
            createdAt: timestamp,
            updatedAt: timestamp,
        };

        await categoryRepository.create(newCategory);
        return respond(201, newCategory);
    } catch (error) {
        console.error('Error creating category:', error);
        return respond(500, { message: 'Failed to create category' });
    }
};

export const updateCategory: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { id } = event.pathParameters || {};
        if (!id) {
            return respond(400, { message: 'Category ID is required' });
        }

        const existingCategory = await categoryRepository.getById(id);
        if (!existingCategory) {
            return respond(404, { message: 'Category not found' });
        }

        const payload = JSON.parse(event.body || '{}');
        const updates: Partial<Category> = {};

        if (typeof payload.name === 'string') {
            const trimmedName = payload.name.trim();
            if (!trimmedName) {
                return respond(400, { message: 'Category name cannot be empty' });
            }

            if (trimmedName !== existingCategory.name) {
                const byName = await categoryRepository.findByName(trimmedName);
                if (byName && byName.id !== id) {
                    return respond(409, { message: 'A category with this name already exists' });
                }
            }
            updates.name = trimmedName;
        }

        if (typeof payload.slug === 'string') {
            const trimmedSlug = payload.slug.trim().toLowerCase();
            if (!trimmedSlug) {
                return respond(400, { message: 'Category slug cannot be empty' });
            }

            if (trimmedSlug !== existingCategory.slug) {
                const bySlug = await categoryRepository.findBySlug(trimmedSlug);
                if (bySlug && bySlug.id !== id) {
                    return respond(409, { message: 'A category with this slug already exists' });
                }
            }
            updates.slug = trimmedSlug;
        }

        if (typeof payload.description === 'string') {
            updates.description = payload.description.trim();
        }

        if (typeof payload.showInHeader === 'boolean') {
            updates.showInHeader = payload.showInHeader;
        } else if (typeof payload.showInHeader === 'string') {
            const normalized = payload.showInHeader.trim().toLowerCase();
            if (normalized === 'true') {
                updates.showInHeader = true;
            } else if (normalized === 'false') {
                updates.showInHeader = false;
            }
        }

        if (payload.headerOrder !== undefined) {
            if (!isValidHeaderOrder(payload.headerOrder)) {
                return respond(400, { message: 'Header order must be a positive whole number or null' });
            }
            updates.headerOrder = payload.headerOrder;
        }

        const parentNormalization = normalizeParentCategoryId(payload.parentCategoryId);
        if (parentNormalization.provided) {
            const desiredParentId = parentNormalization.value;

            if (desiredParentId === existingCategory.id) {
                return respond(400, { message: 'Category cannot be its own parent' });
            }

            if (desiredParentId) {
                const parentCategory = await categoryRepository.getById(desiredParentId);
                if (!parentCategory) {
                    return respond(400, { message: 'Parent category not found' });
                }

                const { items: allCategories } = await categoryRepository.scan();
                const lookup = buildCategoryLookup(allCategories);

                if (createsCycle(desiredParentId, existingCategory.id, lookup)) {
                    return respond(400, { message: 'Cannot assign a descendant category as the parent' });
                }
            }

            updates.parentCategoryId = desiredParentId ?? null;
        }

        if (Object.keys(updates).length === 0) {
            return respond(400, { message: 'No valid category fields provided for update' });
        }

        const updatedCategory = await categoryRepository.update(id, updates);
        if (!updatedCategory) {
            return respond(404, { message: 'Category not found' });
        }

        return respond(200, updatedCategory);
    } catch (error) {
        console.error('Error updating category:', error);
        return respond(500, { message: 'Failed to update category' });
    }
};

export const deleteCategory: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { id } = event.pathParameters || {};
        if (!id) {
            return respond(400, { message: 'Category ID is required' });
        }

        const category = await categoryRepository.getById(id);
        if (!category) {
            return respond(404, { message: 'Category not found' });
        }

        const { items: linkedArticles } = await articleRepository.scan({
            filterExpression: 'categoryId = :categoryId',
            expressionAttributeValues: { ':categoryId': id },
            limit: 1,
        });

        if (linkedArticles.length > 0) {
            return respond(400, { message: 'Category is in use by existing articles and cannot be deleted' });
        }

        const { items: childCategories } = await categoryRepository.scan({
            filterExpression: 'parentCategoryId = :parentId',
            expressionAttributeValues: { ':parentId': id },
            limit: 1,
        });

        if (childCategories.length > 0) {
            return respond(400, { message: 'Category has nested categories. Reassign or remove them before deleting.' });
        }

        const deleted = await categoryRepository.delete(id);
        if (!deleted) {
            return respond(500, { message: 'Failed to delete category' });
        }

        return respond(204, null);
    } catch (error) {
        console.error('Error deleting category:', error);
        return respond(500, { message: 'Failed to delete category' });
    }
};

// --- COMMENTS ---
const createAvatarUrl = (name: string) => `https://ui-avatars.com/api/?background=random&name=${encodeURIComponent(name)}`;

export const getPendingComments: APIGatewayProxyHandlerV2 = async () => {
    try {
        const pendingComments = await commentRepository.findByStatus('PENDING');
        if (pendingComments.length === 0) {
            return respond(200, []);
        }

        pendingComments.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        const uniqueArticleIds = Array.from(new Set(pendingComments.map(comment => comment.articleId)));
        const articles = await Promise.all(uniqueArticleIds.map(async (articleId) => {
            try {
                const article = await articleRepository.getById(articleId);
                return article ? { id: articleId, article } : null;
            } catch (error) {
                console.warn('Failed to load article for pending comment', { articleId, error });
                return null;
            }
        }));

        const articleMap = new Map<string, { id: string; title: string; slug: string }>();
        articles.forEach(entry => {
            if (entry?.article) {
                articleMap.set(entry.id, {
                    id: entry.article.id,
                    title: entry.article.title,
                    slug: entry.article.slug,
                });
            }
        });

        const responsePayload = pendingComments.map(comment => ({
            ...comment,
            article: articleMap.get(comment.articleId) ?? {
                id: comment.articleId,
                title: 'Unknown article',
                slug: '#',
            },
        }));

        return respond(200, responsePayload);
    } catch (error) {
        console.error('Error fetching pending comments:', error);
        return respond(500, { message: 'Failed to fetch pending comments' });
    }
};

export const postComment: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const articleId = event.pathParameters?.id || event.pathParameters?.articleId;
        if (!articleId) {
            return respond(400, { message: 'Article ID is required' });
        }

        const article = await articleRepository.getById(articleId);
        if (!article) {
            return respond(404, { message: 'Article not found' });
        }

        const payload = JSON.parse(event.body || '{}');
        const text = typeof payload.text === 'string' ? payload.text.trim() : '';
        if (!text) {
            return respond(400, { message: 'Comment text is required' });
        }

        const authorNameRaw = typeof payload.authorName === 'string' ? payload.authorName.trim() : '';
        const authorName = authorNameRaw || 'Reader';
        const authorEmailRaw = typeof payload.authorEmail === 'string' ? payload.authorEmail.trim() : '';
        const authorEmail = authorEmailRaw ? authorEmailRaw.toLowerCase() : undefined;
        const authorAvatarUrl = typeof payload.authorAvatarUrl === 'string' && payload.authorAvatarUrl.trim()
            ? payload.authorAvatarUrl.trim()
            : createAvatarUrl(authorName);

        const now = new Date().toISOString();
        const comment: Comment = {
            id: uuidv4(),
            articleId,
            authorName,
            authorEmail,
            authorAvatarUrl,
            text,
            status: 'PENDING',
            date: now,
            createdAt: now,
            updatedAt: now,
        };

        await commentRepository.create(comment);

        return respond(201, comment);
    } catch (error) {
        console.error('Error posting comment:', error);
        return respond(500, { message: 'Failed to post comment' });
    }
};

export const updateCommentStatus: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const articleId = event.pathParameters?.articleId || event.pathParameters?.id;
        const commentId = event.pathParameters?.commentId;

        if (!articleId || !commentId) {
            return respond(400, { message: 'Article ID and comment ID are required' });
        }

        const payload = JSON.parse(event.body || '{}');
        const status = typeof payload.status === 'string' ? payload.status.trim().toUpperCase() : '';

        if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) {
            return respond(400, { message: 'Invalid comment status' });
        }

        const existingComment = await commentRepository.getById(commentId);

        if (!existingComment || existingComment.articleId !== articleId) {
            return respond(404, { message: 'Comment not found' });
        }

        const updatedComment = await commentRepository.update(commentId, {
            status,
            updatedAt: new Date().toISOString(),
        });

        if (!updatedComment) {
            return respond(404, { message: 'Comment not found' });
        }

        return respond(200, updatedComment);
    } catch (error) {
        console.error('Error updating comment status:', error);
        return respond(500, { message: 'Failed to update comment status' });
    }
};

// --- NOTIFICATIONS ---
export const getNotificationsForUser: APIGatewayProxyHandlerV2 = async (event) => {
    const { userId } = event.pathParameters || {};
    const { items: userNotifications } = await notificationRepository.scan({
        filterExpression: 'userId = :userId',
        expressionAttributeValues: { ':userId': userId }
    });
    
    // Sort by timestamp
    userNotifications.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    
    return respond(200, userNotifications);
};

// --- TAGS ---
export const getAllTags: APIGatewayProxyHandlerV2 = async () => {
    const tagCounts = new Map<string, number>();
    const { items: articles } = await articleRepository.scan({});
    articles.forEach(article => {
        article.tags.forEach(tag => {
            const lowerCaseTag = tag.toLowerCase();
            tagCounts.set(lowerCaseTag, (tagCounts.get(lowerCaseTag) || 0) + 1);
        });
    });
    const result = Array.from(tagCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);
    return respond(200, result);
};

// --- MISC ---
export const getSubscribers: APIGatewayProxyHandlerV2 = async () => {
    try {
        const { items: subscribers } = await subscriberRepository.scan({
            filterExpression: 'isActive = :isActive',
            expressionAttributeValues: { ':isActive': true }
        });
        return respond(200, subscribers);
    } catch (error) {
        console.error('Error fetching subscribers:', error);
        return respond(500, { message: 'Failed to fetch subscribers' });
    }
};

export const subscribe: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { email: rawEmail } = JSON.parse(event.body || '{}');
        const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

        if (!email) {
            return respond(400, { message: 'Email is required' });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return respond(400, { message: 'Invalid email address' });
        }

        const existingSubscriber = await subscriberRepository.findByEmail(email, { includeInactive: true });
        if (existingSubscriber) {
            if (existingSubscriber.isActive) {
                return respond(409, { message: 'Subscriber already exists' });
            }

            const reactivatedSubscriber = await subscriberRepository.update(existingSubscriber.id, {
                isActive: true,
                subscribedAt: new Date().toISOString(),
                unsubscribedAt: undefined,
            });

            return respond(200, reactivatedSubscriber);
        }

        const now = new Date().toISOString();
        const newSubscriber: Subscriber = {
            id: uuidv4(),
            email,
            isActive: true,
            subscribedAt: now,
            createdAt: now,
            updatedAt: now,
        };

        await subscriberRepository.create(newSubscriber);
        return respond(201, newSubscriber);
    } catch (error) {
        console.error('Error subscribing to newsletter:', error);
        return respond(500, { message: 'Failed to subscribe to newsletter' });
    }
};
export const contact: APIGatewayProxyHandlerV2 = async (event) => {
    console.log('Contact form submitted (mock):', JSON.parse(event.body || '{}'));
    return respond(204, null);
};

export const getUploadUrl: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const { fileName, fileType } = JSON.parse(event.body || '{}');
        
        if (!fileName || !fileType) {
            return respond(400, { message: 'fileName and fileType are required' });
        }

        const { uploadUrl, fileKey, fileUrl } = await generateUploadUrl(fileName, fileType);
        
        return respond(200, {
            uploadUrl,
            fileKey,
            fileUrl
        });
    } catch (error) {
        console.error('Error generating upload URL:', error);
        return respond(500, { message: 'Error generating upload URL' });
    }
};


