import React, { useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, PenSquare, Sparkles } from 'lucide-react';
import Button from '../../../components/ui/Button';
import Modal from '../../../components/ui/Modal';
import { fetchAuthors, fetchCategories, createArticle, uploadFileToS3 } from '../../../services/api';
import { Category, ArticleStatus, User, UserRole } from '../../../types';
import { useAuth } from '../../../hooks/useAuth';
import RichTextEditor from '../../../components/ui/RichTextEditor';
import { getYouTubeVideoId, getYouTubeWatchUrl } from '../../../utils/youtube';
import { notifyError, notifySuccess } from '../../../utils/notify';

const buildContentWithGalleryMetadata = (html: string, galleryUrls: string[]): string => {
    if (!html) {
        html = '';
    }

    if (!galleryUrls.length) {
        return html;
    }

    try {
        if (typeof DOMParser !== 'undefined') {
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            doc.querySelectorAll('[data-inline-gallery]').forEach(node => node.remove());

            const container = doc.createElement('div');
            container.setAttribute('data-inline-gallery', 'true');
            container.setAttribute('style', 'display:none;');

            galleryUrls.forEach(url => {
                const span = doc.createElement('span');
                span.setAttribute('data-gallery-url', url);
                container.appendChild(span);
            });

            doc.body.appendChild(container);
            return doc.body.innerHTML;
        }
    } catch (error) {
        console.warn('Failed to embed gallery metadata into article content', error);
    }

    const fallbackMetadata = `<div data-inline-gallery style="display:none;">${galleryUrls
        .map(url => `<span data-gallery-url="${url}"></span>`)
        .join('')}</div>`;
    return `${html}${fallbackMetadata}`;
};

const CreateArticle: React.FC = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const formRef = useRef<HTMLFormElement | null>(null);
    const [categories, setCategories] = useState<Category[]>([]);
    const [authors, setAuthors] = useState<User[]>([]);
    const [selectedAuthorId, setSelectedAuthorId] = useState(
        user?.role === UserRole.AUTHOR ? user.id : ''
    );
    const [isLoadingAuthors, setIsLoadingAuthors] = useState(true);
    const [content, setContent] = useState('');
    const [videoUrl, setVideoUrl] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [coverImageFile, setCoverImageFile] = useState<File | null>(null);
    const canPublish = user?.role === UserRole.EDITOR || user?.role === UserRole.ADMIN;
    const dashboardPath = user?.role === UserRole.ADMIN ? '/dashboard/admin' : canPublish ? '/dashboard/editor' : '/dashboard/author';
    const [galleryImageFiles, setGalleryImageFiles] = useState<File[]>([]);
    const [successState, setSuccessState] = useState<{ id: string; title: string; categoryName: string; isVideo: boolean } | null>(null);

    useEffect(() => {
        Promise.all([fetchCategories(), fetchAuthors()])
            .then(([categoryData, authorData]) => {
                setCategories(categoryData);
                setAuthors(authorData);
                if (user?.role === UserRole.AUTHOR) {
                    setSelectedAuthorId(user.id);
                }
            })
            .catch(error => {
                console.error('Failed to load article form options:', error);
                notifyError('Failed to load categories or authors.');
            })
            .finally(() => setIsLoadingAuthors(false));
    }, [user]);

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (isSubmitting) return;
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const isDraft = submitter?.getAttribute('value') === 'draft';
        setIsSubmitting(true);
        
        try {
            const formData = new FormData(e.currentTarget);
            const normalizedVideoUrl = getYouTubeWatchUrl(videoUrl);
            const hasVideo = Boolean(normalizedVideoUrl);
            let coverImageUrl = '';
            let galleryImageUrls: string[] = [];

            if (videoUrl.trim() && !getYouTubeVideoId(videoUrl)) {
                notifyError('Please enter a valid YouTube link.');
                setIsSubmitting(false);
                return;
            }

            console.log('Form data:', Object.fromEntries(formData.entries()));
            console.log('Cover image file:', coverImageFile);

            if (coverImageFile) {
                try {
                    console.log('Starting file upload to S3...');
                    console.log('File details:', {
                        name: coverImageFile.name,
                        type: coverImageFile.type,
                        size: coverImageFile.size
                    });
                    
                    coverImageUrl = await uploadFileToS3(coverImageFile);
                    console.log('File uploaded successfully. URL:', coverImageUrl);
                } catch (error) {
                    console.error('Error uploading image:', {
                        error,
                        message: error.message,
                        stack: error.stack,
                        name: error.name
                    });
                    notifyError('Failed to upload image. Please check console for details.');
                    setIsSubmitting(false);
                    return;
                }
            }

            if (galleryImageFiles.length > 0) {
                try {
                    galleryImageUrls = await Promise.all(
                        galleryImageFiles.map(async (file) => {
                            console.log('Uploading gallery image:', {
                                name: file.name,
                                type: file.type,
                                size: file.size,
                            });
                            return uploadFileToS3(file);
                        })
                    );
                } catch (error) {
                    console.error('Error uploading gallery images:', {
                        error,
                        message: error.message,
                        stack: error.stack,
                        name: error.name,
                    });
                    notifyError('Failed to upload additional images. Please check console for details.');
                    setIsSubmitting(false);
                    return;
                }
            }

            const articleData = {
                title: formData.get('title') as string,
                summary: formData.get('summary') as string,
                content: buildContentWithGalleryMetadata(content, galleryImageUrls),
                categoryId: formData.get('category') as string,
                tags: (formData.get('tags') as string).split(',').map(tag => tag.trim()),
                authorId: selectedAuthorId,
                status: isDraft ? ArticleStatus.DRAFT : ArticleStatus.PENDING_REVIEW,
                coverImageUrl: coverImageUrl,
                imageUrls: galleryImageUrls,
                videoUrl: normalizedVideoUrl || undefined,
            };
            const selectedCategory = categories.find(cat => cat.id === articleData.categoryId);
            console.log('[CreateArticle] Prepared article payload', {
                coverImageUrl,
                galleryImageUrls,
                contentHasMetadata: articleData.content.includes('data-inline-gallery'),
            });
            
            if (!articleData.title || !articleData.categoryId) {
                notifyError('Title and category are required.');
                setIsSubmitting(false);
                return;
            }

            if (!isDraft && !hasVideo && (!articleData.summary || !content)) {
                notifyError('Summary and Content are required unless you provide a YouTube link.');
                setIsSubmitting(false);
                return;
            }

            const createdArticle = await createArticle(articleData);
            if (isDraft) {
                if (createdArticle.status !== ArticleStatus.DRAFT) {
                    throw new Error('The server did not save this article as a draft.');
                }
                notifySuccess('Draft saved.');
                navigate(canPublish
                    ? '/dashboard/editor/articles?status=Draft'
                    : `/dashboard/author/edit/${createdArticle.id}`);
                return;
            }
            formRef.current?.reset();
            setContent('');
            setVideoUrl('');
            setCoverImageFile(null);
            setGalleryImageFiles([]);
            setSelectedAuthorId(user?.role === UserRole.AUTHOR ? user.id : '');
            setSuccessState({
                id: createdArticle.id,
                title: articleData.title,
                categoryName: selectedCategory?.name || 'Selected category',
                isVideo: hasVideo,
            });
        } catch (error) {
            console.error('Failed to create article:', error);
            notifyError(error instanceof Error ? error.message : 'Failed to save the article.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <>
        <div className="bg-white p-8 rounded-lg shadow-md">
            <h2 className="text-2xl font-bold text-gray-800 mb-6">Create New Article</h2>
            <form ref={formRef} onSubmit={handleSubmit} className="space-y-6">
                <div>
                    <label htmlFor="title" className="block text-sm font-medium text-gray-700">Article Title</label>
                    <input type="text" id="title" name="title" required className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500" />
                </div>
                <div>
                    <label htmlFor="videoUrl" className="block text-sm font-medium text-gray-700">YouTube Link</label>
                    <input
                        type="url"
                        id="videoUrl"
                        name="videoUrl"
                        value={videoUrl}
                        onChange={(e) => setVideoUrl(e.target.value)}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                    />
                    <p className="mt-1 text-xs text-gray-500">For video news, paste a YouTube link here. Summary and Main Content can be left empty.</p>
                </div>
                <div>
                    <label htmlFor="summary" className="block text-sm font-medium text-gray-700">Summary</label>
                    <textarea id="summary" name="summary" rows={3} className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500"></textarea>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-700">Main Content</label>
                    <div className="mt-1">
                      <RichTextEditor value={content} onChange={setContent} />
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                        <label htmlFor="category" className="block text-sm font-medium text-gray-700">Category</label>
                        <select id="category" name="category" required defaultValue="" className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                            <option value="" disabled>Select a category</option>
                            {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="author" className="block text-sm font-medium text-gray-700">Author</label>
                        <select
                            id="author"
                            name="author"
                            value={selectedAuthorId}
                            onChange={event => setSelectedAuthorId(event.target.value)}
                            disabled={isLoadingAuthors}
                            className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100"
                        >
                            <option value="">{isLoadingAuthors ? 'Loading authors...' : 'No author'}</option>
                            {authors.map(author => <option key={author.id} value={author.id}>{author.name}</option>)}
                        </select>
                    </div>
                </div>
                <div>
                    <label htmlFor="tags" className="block text-sm font-medium text-gray-700">Tags (comma-separated)</label>
                    <input type="text" id="tags" name="tags" className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500" />
                </div>
                <div>
                    <label htmlFor="coverImage" className="block text-sm font-medium text-gray-700">Cover Image</label>
                    <input type="file" id="coverImage" name="coverImage" onChange={(e) => setCoverImageFile(e.target.files ? e.target.files[0] : null)} className="mt-1 block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
                </div>
                <div>
                    <label htmlFor="galleryImages" className="block text-sm font-medium text-gray-700">Additional Images</label>
                    <input
                        type="file"
                        id="galleryImages"
                        name="galleryImages"
                        multiple
                        onChange={(e) => setGalleryImageFiles(e.target.files ? Array.from(e.target.files) : [])}
                        className="mt-1 block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    />
                    {galleryImageFiles.length > 0 && (
                        <p className="mt-1 text-xs text-gray-500">
                            Selected {galleryImageFiles.length} file{galleryImageFiles.length > 1 ? 's' : ''}: {galleryImageFiles.map(file => file.name).join(', ')}
                        </p>
                    )}
                </div>
                <div className="flex justify-end space-x-4">
                    <Button type="button" variant="secondary" onClick={() => navigate(dashboardPath)} disabled={isSubmitting}>Cancel</Button>
                    <Button type="submit" variant="primary" disabled={isSubmitting}>
                        {isSubmitting ? 'Submitting...' : 'Submit for Review'}
                    </Button>
                    <Button type="submit" value="draft" variant="ghost" disabled={isSubmitting}>Save as Draft</Button>
                </div>
            </form>
        </div>
        <Modal
            isOpen={Boolean(successState)}
            onClose={() => setSuccessState(null)}
            title="Submission Complete"
        >
            {successState && (
                <div className="overflow-hidden rounded-3xl border border-emerald-100 bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.2),_transparent_42%),linear-gradient(180deg,_#ffffff_0%,_#f3fbf7_100%)]">
                    <div className="border-b border-emerald-100/80 px-6 py-6">
                        <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-[0_16px_40px_rgba(16,185,129,0.28)]">
                            <CheckCircle2 size={28} />
                        </div>
                        <div className="space-y-2">
                            <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700">
                                <Sparkles size={14} />
                                Ready For Review
                            </p>
                            <h4 className="text-2xl font-bold text-zinc-900">Article submitted successfully</h4>
                            <p className="max-w-xl text-sm leading-6 text-zinc-600">
                                Your {successState.isVideo ? 'video story' : 'article'} has been sent to the editorial queue.
                                It is now waiting for review before publication.
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-3 px-6 py-5 sm:grid-cols-2">
                        <div className="rounded-2xl border border-white/80 bg-white/90 p-4 shadow-sm">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">Headline</p>
                            <p className="mt-2 text-sm font-semibold leading-6 text-zinc-900">{successState.title}</p>
                        </div>
                        <div className="rounded-2xl border border-white/80 bg-white/90 p-4 shadow-sm">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">Category</p>
                            <p className="mt-2 text-sm font-semibold leading-6 text-zinc-900">{successState.categoryName}</p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 border-t border-emerald-100/80 bg-white/70 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <button
                            type="button"
                            onClick={() => setSuccessState(null)}
                            className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-600 transition-colors hover:text-zinc-900"
                        >
                            <PenSquare size={16} />
                            Create another article
                        </button>
                        <Button
                            type="button"
                            variant="primary"
                            onClick={() => navigate(canPublish ? `/dashboard/editor/review/${successState.id}` : dashboardPath)}
                            className="w-full gap-2 rounded-full px-5 py-3 sm:w-auto"
                        >
                            {canPublish ? 'Review and publish' : 'Go to dashboard'}
                            <ArrowRight size={16} />
                        </Button>
                    </div>
                </div>
            )}
        </Modal>
        </>
    );
};

export default CreateArticle;
