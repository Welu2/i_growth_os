import { useState } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../../components/Modal';
import type { ReadyGrowthController } from '../../app/useGrowth';
import { findDuplicate, type Resource } from './selectors';

interface SaveResourceDialogProps {
  open: boolean;
  dispatch: ReadyGrowthController['dispatch'];
  resourcesByVideo: Map<string, Resource>;
  onClose: () => void;
  onShowDuplicate: (resource: Resource) => void;
}

/** Remains mounted while closed so dismissing the dialog does not discard a draft. */
export function SaveResourceDialog({ open, dispatch, resourcesByVideo, onClose, onShowDuplicate }: SaveResourceDialogProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const duplicate = findDuplicate(url, resourcesByVideo);

  async function save() {
    if (saving || duplicate) return;
    setSaving(true);
    try {
      if (await dispatch({ type: 'resource.add', id: crypto.randomUUID(), title, url })) {
        setTitle('');
        setUrl('');
        onClose();
      }
    } finally { setSaving(false); }
  }

  if (!open) return null;
  return <Modal title="Save video" onClose={onClose}>
    <p>YouTube or TikTok link</p>
    <form className="stack" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label>Give it a name<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="An idea worth trying" maxLength={160} required autoFocus /></label>
      <label>Video link<input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" maxLength={500} required /></label>
      {duplicate && <p className="callout">Already saved as “{duplicate.title}”.
        <button type="button" className="subtle-button" onClick={() => {
          onShowDuplicate(duplicate);
          setTitle('');
          setUrl('');
          onClose();
        }}>Show saved video</button>
      </p>}
      <button className="primary-button" aria-label={saving ? 'Saving…' : 'Save resource'} disabled={saving || Boolean(duplicate)}>
        <Save size={18} aria-hidden="true" />{saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  </Modal>;
}
