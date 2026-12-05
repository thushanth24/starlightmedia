import React, { useEffect, useRef } from 'react';

// Quill is loaded on demand from the CDN the first time an editor mounts, so
// public pages never pay for it. It attaches to the window object.
const QUILL_JS = 'https://cdn.jsdelivr.net/npm/quill@2.0.2/dist/quill.js';
const QUILL_CSS = 'https://cdn.jsdelivr.net/npm/quill@2.0.2/dist/quill.snow.css';

let quillLoader: Promise<any> | null = null;

const loadQuill = (): Promise<any> => {
  const existing = (window as any).Quill;
  if (existing) return Promise.resolve(existing);

  if (!quillLoader) {
    quillLoader = new Promise((resolve, reject) => {
      if (!document.querySelector(`link[href="${QUILL_CSS}"]`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = QUILL_CSS;
        document.head.appendChild(link);
      }

      const script = document.createElement('script');
      script.src = QUILL_JS;
      script.onload = () => resolve((window as any).Quill);
      script.onerror = () => {
        quillLoader = null;
        reject(new Error('Failed to load the Quill editor'));
      };
      document.head.appendChild(script);
    });
  }

  return quillLoader;
};

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ value, onChange, placeholder }) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const quillInstanceRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    let cancelled = false;

    loadQuill()
      .then((Quill) => {
        if (cancelled || !editorRef.current || quillInstanceRef.current) return;

        const quill = new Quill(editorRef.current, {
          theme: 'snow',
          placeholder: placeholder || 'Start writing your amazing article...',
          modules: {
            toolbar: [
              [{ 'header': [1, 2, 3, false] }],
              ['bold', 'italic', 'underline', 'strike'],
              ['blockquote', 'code-block'],
              [{ 'list': 'ordered' }, { 'list': 'bullet' }],
              [{ 'indent': '-1' }, { 'indent': '+1' }],
              ['link', 'image'],
              ['clean']
            ],
          },
        });

        quillInstanceRef.current = quill;

        if (valueRef.current) {
          quill.root.innerHTML = valueRef.current;
        }

        quill.on('text-change', () => {
          const editorContent = quill.root.innerHTML;
          if (editorContent === '<p><br></p>') {
            onChangeRef.current('');
          } else {
            onChangeRef.current(editorContent);
          }
        });
      })
      .catch((error) => {
        console.error(error);
      });

    return () => { cancelled = true; };
  }, [placeholder]);

  useEffect(() => {
    const quill = quillInstanceRef.current;
    if (quill && quill.root.innerHTML !== value) {
        if (value === '') {
            quill.setText('');
        } else {
            const delta = quill.clipboard.convert(value);
            quill.setContents(delta, 'silent');
        }
    }
  }, [value]);

  return <div ref={editorRef} style={{ height: '400px', backgroundColor: 'white' }} />;
};

export default RichTextEditor;
