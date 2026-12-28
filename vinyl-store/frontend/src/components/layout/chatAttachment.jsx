import { useEffect, useRef, useState } from "react";
import { fetchChatAttachment, uploadChatAttachment } from "../../services/supportChatApi.js";

const limits = {
  "image/jpeg": 5, "image/png": 5, "image/gif": 5, "image/webp": 5,
  "application/pdf": 10, "video/mp4": 25, "video/webm": 25,
};

export function AttachButton({ auth, conversationId, disabled, onSent, onClosed }) {
  const picker = useRef(null);
  const request = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);

  async function choose(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || disabled || request.current) return;
    if (!Object.hasOwn(limits, file.type)) return setError("Choose a JPG, PNG, GIF, WebP, PDF, MP4 or WebM file.");
    if (!file.size) return setError("The file is empty.");
    const limit = limits[file.type];
    if (file.size > limit * 1024 * 1024) return setError(`This file must be ${limit} MB or smaller.`);

    setError("");
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const message = await uploadChatAttachment(auth, conversationId, file, controller.signal);
      if (!controller.signal.aborted) onSent(message);
    } catch (failure) {
      if (!controller.signal.aborted) {
        if (failure.status === 409 && failure.message === "This chat is closed") {
          onClosed();
          return;
        }
        setError(failure instanceof TypeError
          ? "Upload interrupted. Check the conversation before retrying."
          : failure.message);
      }
    } finally {
      request.current = null;
      setBusy(false);
    }
  }

  return (
    <>
      <div className="chat-attach">
        <input hidden type="file" aria-label="Choose attachment" ref={picker}
          disabled={disabled || busy} accept={Object.keys(limits).join(",")} onChange={choose} />
        <button type="button" disabled={disabled || busy} onClick={() => picker.current.click()}>
          {busy ? "Uploading…" : "Attach"}
        </button>
        <small>Images up to 5 MB · PDF 10 MB · Video 25 MB</small>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function ChatAttachment({ message, session }) {
  const { attachmentType: type, attachmentUrl: path, conversationId } = message;
  if (!path) return null;
  if (conversationId !== session.conversationId || !Object.hasOwn(limits, type)
    || typeof path !== "string" || !path.startsWith(`/uploads/${conversationId}/`)
    || !/^\/uploads\/\d+\/[\w-]+\.(jpg|jpeg|png|gif|webp|pdf|mp4|webm)$/i.test(path)) {
    return <p>Attachment unavailable</p>;
  }
  return <AttachmentFile key={path} path={path} type={type} auth={session.auth} />;
}

function AttachmentFile({ path, type, auth }) {
  const [file, setFile] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let url;
    fetchChatAttachment(auth, path, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      // Keep a blob opened in a new tab restricted to the allowed attachment type.
      url = URL.createObjectURL(blob.type === type ? blob : blob.slice(0, blob.size, type));
      setFile({ auth, url });
    }).catch(() => {
      if (!controller.signal.aborted) setFile({ auth, url: null });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [auth, path, type]);

  if (file?.auth !== auth) return <p>Loading attachment&hellip;</p>;
  if (!file.url) return <p>Attachment unavailable</p>;
  if (type.startsWith("image/")) {
    return (
      <a href={file.url} target="_blank" rel="noopener noreferrer">
        <img src={file.url} alt="Chat attachment" />
      </a>
    );
  }

  return (
    <a href={file.url} download={path.split("/").pop()}>
      {type === "application/pdf" ? "Download PDF" : "Download video"}
    </a>
  );
}
