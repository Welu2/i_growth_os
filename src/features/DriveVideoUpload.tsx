import { useEffect, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { authorizeDrive, driveClientId, loadDriveAuthorization, uploadDriveVideo, validateVideoFile, type DriveUpload } from '../services/drive';

export function DriveVideoUpload({ online, onClose }: { online: boolean; onClose: () => void }) {
  const [oauth, setOAuth] = useState<Awaited<ReturnType<typeof loadDriveAuthorization>>>();
  const [grant, setGrant] = useState<{ token: string; expiresAt: number }>();
  const [upload, setUpload] = useState<DriveUpload>();
  const [permitted, setPermitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    let closed = false;
    if (driveClientId && online) void loadDriveAuthorization().then((value) => { if (!closed) setOAuth(value); }).catch((e: unknown) => { if (!closed) setError(e instanceof Error ? e.message : 'Google could not load.'); });
    return () => { closed = true; active.current?.abort(); };
  }, [online]);
  function connect() {
    if (!oauth) return;
    const controller = new AbortController(); active.current = controller; setBusy(true); setError('');
    void authorizeDrive(oauth, controller.signal).then((value) => { if (!controller.signal.aborted) { setGrant(value); setUpload(undefined); setLink(''); setPermitted(false); setProgress(0); } }).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Connection failed.'); }).finally(() => { if (active.current === controller) setBusy(false); });
  }
  async function save() {
    if (!grant || !upload || !permitted || busy) return;
    if (grant.expiresAt <= Date.now()) { setError('Google access expired. Close this panel and reconnect; check your Drive before uploading again.'); return; }
    const controller = new AbortController(); active.current = controller; setBusy(true); setError('');
    try { const result = await uploadDriveVideo(upload, grant.token, controller.signal, (bytes) => { if (!controller.signal.aborted) setProgress(Math.floor(bytes / upload.file.size * 100)); }); if (!controller.signal.aborted) setLink(result); }
    catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Upload failed. Retry to resume.'); }
    finally { if (active.current === controller) setBusy(false); }
  }
  function disconnect() {
    active.current?.abort();
    if (grant && oauth) oauth.revoke(grant.token, (result) => { if (!result.successful) setError('Local access cleared. To revoke Google permission, use your Google account connections.'); });
    setGrant(undefined); setUpload(undefined); setPermitted(false); setLink(''); setProgress(0); setBusy(false);
  }
  return <Modal title="Save a video to Google Drive" onClose={() => { active.current?.abort(); onClose(); }}>
    <p>Choose a video file from your device and save it in your own Google Drive. The upload uses your Google storage allowance. Other Growth OS users cannot see it through this app.</p>
    <p className="fine-print">Connect the Google account where you want the file saved. Drive authorization is separate from your Growth OS account. Uploading does not analyze the video or add it to a learning plan.</p>
    {!driveClientId && <p className="callout">Google Drive upload needs to be enabled by the app owner. You can upload your file directly in Google Drive meanwhile.</p>}
    {!online && <p role="status">Reconnect to upload a video. Your saved practice is still available offline.</p>}
    {driveClientId && !grant && <button className="primary-button" disabled={!oauth || busy || !online} onClick={connect}>{busy ? 'Waiting for Google…' : 'Connect Google Drive'}</button>}
    {grant && <div className="stack"><span className="pill">Google Drive authorized for this panel</span><label htmlFor="drive-video-file">Choose your video file (up to 250 MB)</label><input id="drive-video-file" type="file" accept="video/*" disabled={busy || Boolean(link)} onChange={(event) => { const file = event.target.files?.[0]; setError(''); setUpload(undefined); setLink(''); setPermitted(false); setProgress(0); if (file) try { validateVideoFile(file); setUpload({ file }); } catch (e) { setError(e instanceof Error ? e.message : 'Invalid video.'); } }} />
      {upload && <p>{upload.file.name} · {(upload.file.size / (1024 * 1024)).toFixed(1)} MB</p>}
      <label className="toggle-row"><span>I own this video or have permission to store it</span><input type="checkbox" checked={permitted} disabled={busy || Boolean(link)} onChange={(e) => setPermitted(e.target.checked)} /></label>
      <button className="primary-button" disabled={!upload || !permitted || busy || !online || Boolean(link)} onClick={() => void save()}>{link ? 'Saved in Google Drive' : busy ? 'Uploading…' : upload?.id ? 'Retry upload' : 'Upload video to my Drive'}</button>
      {(busy && upload || progress > 0) && <div role="status"><progress value={progress} max={100} aria-label="Video upload progress" /> {progress}%</div>}
      {link && <p><a href={link} target="_blank" rel="noopener noreferrer">Open saved video in Google Drive ↗</a></p>}
      <button className="subtle-button" disabled={busy} onClick={disconnect}>Disconnect and revoke Google access</button>
    </div>}
    {busy && <button className="secondary-button" onClick={() => { active.current?.abort(); setBusy(false); setError('Stopped. If uploading, keep this panel open to retry the same file.'); }}>Cancel</button>}
    {error && <p className="error" role="alert">{error}</p>}
    <p className="fine-print">Keep this panel open while uploading. Retry here after a connection failure to resume. Closing clears local access and upload progress; completed files remain in Drive. Check Drive before starting again. Delete files and manage sharing in Drive.</p>
    <div className="button-row"><a href="https://drive.google.com/drive/my-drive" target="_blank" rel="noopener noreferrer">Open Google Drive ↗</a><a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">Manage Google connections ↗</a></div>
  </Modal>;
}
