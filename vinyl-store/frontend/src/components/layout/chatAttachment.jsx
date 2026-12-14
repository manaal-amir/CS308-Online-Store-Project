import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../../services/api.js";
import { uploadChatAttachment } from "../../services/supportChatApi.js";

const limits = {
  "image/jpeg": 5, "image/png": 5, "image/gif": 5, "image/webp": 5,
  "application/pdf": 10, "video/mp4": 25, "video/webm": 25,
};

export function AttachButton({ token, conversationId, disabled, onSent }) {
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
    if (!token) return setError("Guest chats cannot send files. Your file was not uploaded.");

    setError("");
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const message = await uploadChatAttachment(token, conversationId, file, controller.signal);
      if (!controller.signal.aborted) onSent(message);
    } catch (failure) {
      if (!controller.signal.aborted) {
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
        <small>{token ? "Images up to 5 MB · PDF 10 MB · Video 25 MB" : "Sending files requires a signed-in account."}</small>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function ChatAttachment({ message }) {
  const [failed, setFailed] = useState(false);
  const { attachmentType: type, attachmentUrl: path, conversationId } = message;
  if (!path) return null;
  if (!Object.hasOwn(limits, type) || !path.startsWith(`/uploads/${conversationId}/`)
    || !/^\/uploads\/\d+\/[\w-]+\.(jpg|jpeg|png|gif|webp|pdf|mp4|webm)$/i.test(path)) {
    return <p>Attachment unavailable</p>;
  }
  const url = API_BASE_URL + path;
  if (type.startsWith("image/")) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer">
        <img src={url} alt="Chat attachment" />
      </a>
    );
  }

  // Browsers ignore the download attribute on cross-origin links.
  async function download(event) {
    if (event.currentTarget.origin === window.location.origin) return;
    event.preventDefault();
    setFailed(false);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = path.split("/").pop();
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <a href={url} download onClick={download}>{type === "application/pdf" ? "Download PDF" : "Download video"}</a>
      {failed && <p role="alert">Download failed. Please try again.</p>}
    </>
  );
}
