import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { fetchArticleById, updateArticle, updateArticleStatus } from '../../../services/api';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/ui/LoadingSpinner';
import { ARTICLE_TIME_ZONE } from '../../../lib/articleDate';
import { Article, ArticleStatus } from '../../../types';
import { notifyError, notifySuccess } from '../../../utils/notify';

type PublicationMode = 'now' | 'schedule' | 'backdate';

const publicationModes: { value: PublicationMode; label: string }[] = [
    { value: 'now', label: 'Publish now' },
    { value: 'schedule', label: 'Schedule for later' },
    { value: 'backdate', label: 'Publish with an earlier date' },
];

const sriLankaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: ARTICLE_TIME_ZONE });
const publicationDateLabel = new Intl.DateTimeFormat('en-LK', {
    timeZone: ARTICLE_TIME_ZONE,
    dateStyle: 'long',
});

const startOfPublicationDate = (date: string): Date => {
    const noon = new Date(date + 'T12:00:00Z');
    if (!Number.isFinite(noon.getTime()) || noon.toISOString().slice(0, 10) !== date) return new Date(NaN);
    const offset = new Intl.DateTimeFormat('en', {
        timeZone: ARTICLE_TIME_ZONE,
        timeZoneName: 'longOffset',
    }).formatToParts(noon).find(part => part.type === 'timeZoneName')?.value;
    const midnight = new Date(date + 'T00:00:00' + (offset?.slice(3) || 'Z'));
    // Keep the selected calendar date if a historical clock change skipped midnight.
    return Number.isFinite(midnight.getTime()) && sriLankaDate.format(midnight) === date ? midnight : noon;
};

const ScheduleArticle: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const [article, setArticle] = useState<Article>();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [mode, setMode] = useState<PublicationMode>('now');
    const [originalDate, setOriginalDate] = useState('');
    const [scheduledDate, setScheduledDate] = useState('');

    useEffect(() => {
        if (!id) {
            setLoading(false);
            return;
        }
        fetchArticleById(id)
            .then(setArticle)
            .catch(() => notifyError('Failed to load the article.'))
            .finally(() => setLoading(false));
    }, [id]);

    const handlePublish = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!id || !article || saving) return;

        const now = new Date();
        let publicationDate: Date | undefined;
        if (mode === 'schedule') {
            publicationDate = new Date(scheduledDate);
            if (!(publicationDate.getTime() > now.getTime())) {
                notifyError('Choose a future time to schedule publication.');
                return;
            }
        }
        if (mode === 'backdate') {
            publicationDate = startOfPublicationDate(originalDate);
            if (!Number.isFinite(publicationDate.getTime()) || originalDate >= sriLankaDate.format(now)) {
                notifyError('Choose a publication date before today in Sri Lanka.');
                return;
            }
        }

        setSaving(true);
        try {
            if (mode === 'now' && article.status !== ArticleStatus.SCHEDULED) {
                await updateArticleStatus(id, ArticleStatus.PUBLISHED);
            } else {
                await updateArticle(id, {
                    status: mode === 'schedule' ? ArticleStatus.SCHEDULED : ArticleStatus.PUBLISHED,
                    publishedAt: (publicationDate ?? now).toISOString(),
                });
            }
            if (mode === 'schedule' && publicationDate) {
                notifySuccess('Article scheduled for ' + publicationDate.toLocaleString() + '.');
            } else if (mode === 'backdate' && publicationDate) {
                notifySuccess('Article published with the date ' + publicationDateLabel.format(publicationDate) + '.');
            } else {
                notifySuccess('Article published.');
            }
            navigate('/dashboard/editor');
        } catch (error) {
            notifyError(error instanceof Error ? error.message : 'Failed to save publication settings.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <LoadingSpinner label="Loading article..." className="py-16" />;
    if (!article) return <Navigate to="/dashboard/editor" replace />;

    return (
        <div className="mx-auto max-w-2xl">
            <div className="rounded-lg bg-white p-8 shadow-md">
                <h2 className="mb-2 text-2xl font-bold text-gray-800">Publish Article</h2>
                <p className="mb-6 text-gray-600">{article.title}</p>

                <form onSubmit={handlePublish} className="space-y-6">
                    <fieldset disabled={saving} className="space-y-3">
                        <legend className="mb-2 text-sm font-medium text-gray-700">Publication options</legend>
                        {publicationModes.map(({ value, label }) => (
                            <label key={value} className="flex items-center gap-2 text-sm text-gray-700">
                                <input type="radio" name="publication-mode" checked={mode === value} onChange={() => setMode(value)} />
                                {label}
                            </label>
                        ))}
                    </fieldset>

                    {mode === 'schedule' && (
                        <div>
                            <label htmlFor="schedule-date" className="block text-sm font-medium text-gray-700">
                                Publication date and time (your local time)
                            </label>
                            <input
                                id="schedule-date"
                                type="datetime-local"
                                value={scheduledDate}
                                onChange={event => setScheduledDate(event.target.value)}
                                required
                                disabled={saving}
                                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2"
                            />
                        </div>
                    )}

                    {mode === 'backdate' && (
                        <div>
                            <label htmlFor="original-date" className="block text-sm font-medium text-gray-700">
                                Original publication date (Sri Lanka time)
                            </label>
                            <input
                                id="original-date"
                                type="date"
                                value={originalDate}
                                onChange={event => setOriginalDate(event.target.value)}
                                max={sriLankaDate.format(Date.now() - 24 * 60 * 60 * 1000)}
                                aria-describedby="backdate-help"
                                required
                                disabled={saving}
                                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2"
                            />
                            <p id="backdate-help" className="mt-2 text-sm text-gray-600">
                                The article goes live immediately with the date you select.
                            </p>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                        <Button type="button" variant="secondary" disabled={saving} onClick={() => navigate('/dashboard/editor/review/' + id)}>
                            Back to Review
                        </Button>
                        <Button type="submit" disabled={saving}>
                            {saving ? 'Saving…' : mode === 'schedule' ? 'Schedule article' : 'Publish article'}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default ScheduleArticle;
