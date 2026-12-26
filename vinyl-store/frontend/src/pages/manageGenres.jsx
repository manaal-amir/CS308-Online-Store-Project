// Genre management for product managers (SCRUM-65 / SCRUM-166): add and remove genres.
import { useEffect, useState } from "react";
import RetryButton from "../components/retryButton.jsx";
import { getProductOptions } from "../services/manageProductsApi.js";
import { addGenre, removeGenre } from "../services/genresApi.js";
import { getAuthSession } from "../utils/authSession.js";
import {
  MAX_GENRE_DESCRIPTION_LENGTH,
  MAX_GENRE_NAME_LENGTH,
  sortGenres,
  validateGenreName,
} from "../utils/genres.js";
import "../styles/manageGenres.css";

export function GenreRow({ genre, busy, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const removing = busy === genre.id;

  return (
    <li className="genre-row">
      <span className="genre-row-name">{genre.name}</span>
      {!confirming && (
        <button
          type="button"
          className="genre-remove-button"
          aria-label={`Remove ${genre.name}`}
          disabled={busy !== null}
          onClick={() => setConfirming(true)}
        >
          Remove
        </button>
      )}
      {confirming && (
        <div className="genre-confirm" role="group" aria-label={`Confirm removing ${genre.name}`}>
          <p>
            Remove “{genre.name}”? Records in this genre are kept, but they will no longer have a
            genre.
          </p>
          <button
            type="button"
            className="genre-remove-button"
            disabled={busy !== null}
            onClick={() => onRemove(genre)}
          >
            {removing ? "Removing…" : "Yes, remove genre"}
          </button>
          <button
            type="button"
            className="genre-keep-button"
            disabled={busy !== null}
            onClick={() => setConfirming(false)}
          >
            Keep genre
          </button>
        </div>
      )}
    </li>
  );
}

export default function ManageGenres() {
  const [session] = useState(getAuthSession);
  const isManager = session?.user?.role === "PRODUCT_MANAGER";
  const [genres, setGenres] = useState([]);
  const [status, setStatus] = useState(isManager ? "loading" : "forbidden");
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!isManager) return undefined;

    const controller = new AbortController();
    getProductOptions(session.token, controller.signal)
      .then((options) => {
        setGenres(sortGenres(options.genres));
        setStatus("ready");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setLoadError(error.message);
        setStatus("error");
      });

    return () => controller.abort();
  }, [isManager, session, reloadKey]);

  function retry() {
    setStatus("loading");
    setLoadError("");
    setReloadKey((key) => key + 1);
  }

  async function handleAdd(event) {
    event.preventDefault();
    if (adding) return;

    const problem = validateGenreName(name, genres);
    setFormError(problem);
    if (problem) return;

    setAdding(true);
    setActionError("");
    setNotice("");
    try {
      const created = await addGenre(session.token, {
        name: name.trim(),
        description: description.trim(),
      });
      setGenres((current) => sortGenres([...current, { id: created.id, name: created.name }]));
      setName("");
      setDescription("");
      setNotice(`Added the genre “${created.name}”.`);
    } catch (error) {
      // 409 means the name already exists (e.g. added a moment ago from another window).
      setFormError(error.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(genre) {
    if (busy !== null) return;

    setBusy(genre.id);
    setActionError("");
    setNotice("");
    try {
      await removeGenre(session.token, genre.id);
      setGenres((current) => current.filter((item) => item.id !== genre.id));
      setNotice(`Removed the genre “${genre.name}”.`);
    } catch (error) {
      if (error.status === 404) {
        // Someone else already removed it, so the list just needs to catch up.
        setGenres((current) => current.filter((item) => item.id !== genre.id));
        setNotice(`The genre “${genre.name}” was already removed.`);
      } else {
        setActionError(`Could not remove “${genre.name}”. ${error.message}`);
      }
    } finally {
      setBusy(null);
    }
  }

  if (status === "forbidden") {
    return (
      <p className="orders-state" role="alert">
        Only product managers can manage genres.
      </p>
    );
  }

  return (
    <section className="manage-genres">
      <h1>Genres</h1>
      <p className="orders-state">
        Add a genre so records can be filed under it, or remove one that is no longer used.
      </p>

      <form className="genre-form" onSubmit={handleAdd} noValidate>
        <label htmlFor="genre-name">Genre name</label>
        <input
          id="genre-name"
          type="text"
          value={name}
          maxLength={MAX_GENRE_NAME_LENGTH}
          disabled={adding}
          onChange={(event) => setName(event.target.value)}
          placeholder="For example Blues"
        />
        <label htmlFor="genre-description">Description (optional)</label>
        <textarea
          id="genre-description"
          rows={3}
          value={description}
          maxLength={MAX_GENRE_DESCRIPTION_LENGTH}
          disabled={adding}
          onChange={(event) => setDescription(event.target.value)}
        />
        <div className="genre-form-footer">
          <button type="submit" className="genre-add-button" disabled={adding}>
            {adding ? "Adding…" : "Add genre"}
          </button>
        </div>
        {formError && (
          <p className="genre-error" role="alert">{formError}</p>
        )}
      </form>

      {notice && <p className="genre-notice" role="status">{notice}</p>}
      {actionError && <p className="genre-error" role="alert">{actionError}</p>}

      {status === "loading" && <p className="orders-state" role="status">Loading genres…</p>}
      {status === "error" && (
        <>
          <p className="genre-error" role="alert">{loadError}</p>
          <RetryButton onClick={retry} />
        </>
      )}
      {status === "ready" && genres.length === 0 && (
        <p className="orders-state">No genres yet. Add the first one above.</p>
      )}
      {status === "ready" && genres.length > 0 && (
        <>
          <p className="genre-count">
            {genres.length} {genres.length === 1 ? "genre" : "genres"}
          </p>
          <ul className="genre-list">
            {genres.map((genre) => (
              <GenreRow key={genre.id} genre={genre} busy={busy} onRemove={handleRemove} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
