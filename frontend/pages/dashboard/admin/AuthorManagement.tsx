import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Edit, MapPin, Phone, PlusCircle, Trash2, UserRoundPen } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/ui/LoadingSpinner';
import Modal from '../../../components/ui/Modal';
import {
  createAuthor,
  deleteUser,
  fetchAuthors,
  updateAuthor,
  uploadFileToS3,
} from '../../../services/api';
import { User } from '../../../types';
import { getImageUrl } from '../../../utils/imageUrl';

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;

const AuthorManagement: React.FC = () => {
  const [authors, setAuthors] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAuthor, setEditingAuthor] = useState<User | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const loadAuthors = async () => {
    try {
      setLoading(true);
      setAuthors(await fetchAuthors());
    } catch (error) {
      console.error('Failed to load authors:', error);
      toast.error('Failed to load authors');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuthors();
  }, []);

  const openModal = (author?: User) => {
    setEditingAuthor(author ?? null);
    setName(author?.name ?? '');
    setPhone(author?.phone ?? '');
    setAddress(author?.address ?? '');
    setPhoto(null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;
    setIsModalOpen(false);
    setEditingAuthor(null);
    setPhoto(null);
  };

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedPhoto = event.target.files?.[0];
    if (!selectedPhoto) return;
    if (!selectedPhoto.type.startsWith('image/')) {
      toast.error('Please select an image file');
      event.target.value = '';
      return;
    }
    if (selectedPhoto.size > MAX_PHOTO_SIZE) {
      toast.error('Photo must be 5 MB or smaller');
      event.target.value = '';
      return;
    }
    setPhoto(selectedPhoto);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedAddress = address.trim();

    if (!trimmedName || !trimmedPhone || !trimmedAddress) {
      toast.error('Name, phone number, and address are required');
      return;
    }
    if (!editingAuthor && !photo) {
      toast.error('Please upload an author photo');
      return;
    }

    try {
      setSubmitting(true);
      let avatarUrl = editingAuthor?.avatarUrl;
      if (photo) avatarUrl = await uploadFileToS3(photo);

      const payload = {
        name: trimmedName,
        phone: trimmedPhone,
        address: trimmedAddress,
        avatarUrl,
      };

      if (editingAuthor) {
        await updateAuthor(editingAuthor.id, payload);
        toast.success('Author updated successfully');
      } else {
        await createAuthor(payload);
        toast.success('Author created successfully');
      }

      setIsModalOpen(false);
      setEditingAuthor(null);
      setPhoto(null);
      await loadAuthors();
    } catch (error) {
      console.error('Failed to save author:', error);
      toast.error(`Failed to ${editingAuthor ? 'update' : 'create'} author`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (author: User) => {
    if (!window.confirm(`Delete ${author.name}? This action cannot be undone.`)) return;
    try {
      await deleteUser(author.id);
      setAuthors(current => current.filter(item => item.id !== author.id));
      toast.success('Author deleted successfully');
    } catch (error) {
      console.error('Failed to delete author:', error);
      toast.error('Failed to delete author');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-3xl font-bold text-gray-800">Authors</h2>
          <p className="mt-1 text-sm text-gray-500">Create and manage author profiles for your newsroom.</p>
        </div>
        <Button className="gap-2" onClick={() => openModal()}>
          <PlusCircle className="h-5 w-5" /> Add Author
        </Button>
      </div>

      {loading ? (
        <div className="rounded-lg bg-white p-10 shadow-md">
          <LoadingSpinner label="Loading authors..." className="py-0" />
        </div>
      ) : authors.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-gray-200 bg-white px-6 py-16 text-center">
          <UserRoundPen className="mx-auto h-12 w-12 text-gray-300" />
          <h3 className="mt-4 text-lg font-semibold text-gray-800">No authors yet</h3>
          <p className="mt-1 text-sm text-gray-500">Add your first author to get started.</p>
          <Button className="mt-5 gap-2" onClick={() => openModal()}>
            <PlusCircle className="h-4 w-4" /> Add Author
          </Button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {authors.map(author => (
            <article key={author.id} className="rounded-xl bg-white p-5 shadow-md">
              <div className="flex items-start gap-4">
                <img
                  src={getImageUrl(author.avatarUrl)}
                  alt={author.name}
                  className="h-16 w-16 shrink-0 rounded-full bg-gray-100 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-lg font-semibold text-gray-900">{author.name}</h3>
                  <div className="mt-3 space-y-2 text-sm text-gray-600">
                    <p className="flex items-start gap-2">
                      <Phone className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                      <span className="break-all">{author.phone || 'No phone number'}</span>
                    </p>
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                      <span className="line-clamp-2">{author.address || 'No address'}</span>
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2 border-t border-gray-100 pt-4">
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => openModal(author)}>
                  <Edit className="h-4 w-4" /> Edit
                </Button>
                <Button variant="danger" size="sm" className="gap-1.5" onClick={() => handleDelete(author)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal isOpen={isModalOpen} onClose={closeModal} title={editingAuthor ? 'Edit Author' : 'Add Author'}>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100">
              {photoPreview || editingAuthor?.avatarUrl ? (
                <img
                  src={photoPreview || getImageUrl(editingAuthor?.avatarUrl || '')}
                  alt="Author preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Camera className="h-7 w-7 text-gray-400" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor="author-photo" className="block text-sm font-medium text-gray-700">Photo</label>
              <input
                id="author-photo"
                type="file"
                accept="image/*"
                required={!editingAuthor}
                onChange={handlePhotoChange}
                className="mt-1 block w-full text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-red-50 file:px-3 file:py-2 file:font-semibold file:text-red-700 hover:file:bg-red-100"
              />
              <p className="mt-1 text-xs text-gray-400">JPG, PNG, or WebP up to 5 MB.</p>
            </div>
          </div>

          <div>
            <label htmlFor="author-name" className="block text-sm font-medium text-gray-700">Name</label>
            <input id="author-name" value={name} onChange={event => setName(event.target.value)} required className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500" placeholder="Full name" />
          </div>
          <div>
            <label htmlFor="author-phone" className="block text-sm font-medium text-gray-700">Phone number</label>
            <input id="author-phone" type="tel" value={phone} onChange={event => setPhone(event.target.value)} required className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500" placeholder="+94 77 123 4567" />
          </div>
          <div>
            <label htmlFor="author-address" className="block text-sm font-medium text-gray-700">Address</label>
            <textarea id="author-address" value={address} onChange={event => setAddress(event.target.value)} required rows={3} className="mt-1 block w-full resize-y rounded-md border border-gray-300 px-3 py-2 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500" placeholder="Street, city, province" />
          </div>

          <div className="flex justify-end gap-3 border-t pt-4">
            <Button variant="secondary" onClick={closeModal} disabled={submitting}>Cancel</Button>
            <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : editingAuthor ? 'Save Changes' : 'Create Author'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AuthorManagement;
