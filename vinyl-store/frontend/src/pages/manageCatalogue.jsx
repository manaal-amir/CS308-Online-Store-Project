import { useEffect, useState } from "react";
import { addCategory, addProduct, getProductOptions } from "../services/manageProductsApi.js";
import { getAuthSession } from "../utils/authSession.js";
import CatalogueRecords from "../components/records/catalogueRecords.jsx";
import "../styles/manageCatalogue.css";

//the third value is the backend's maxLength for that field (product.routes.js)
const textFields = [
  ["name", "Record name", 200],
  ["model", "Edition", 100],
  ["serialNumber", "Serial number", 100],
  ["distributor", "Distributor", 200],
  ["warrantyStatus", "Warranty status", 200],
];

function OptionField({ name, label, options, required = false }) {
  return (
    <label>
      {label}
      <select name={name} required={required} defaultValue="" disabled={!options}>
        <option value="">
          {!options ? "Options unavailable" : required ? `Select ${label.toLowerCase()}` : "None"}
        </option>
        {options?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

function Categories({ token, categories, onAdded }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.categoryName.value.trim();
    setNotice("");
    setError("");
    if (!name) return setError("Enter a category name.");
    if (busy) return;
    setBusy(true);
    try {
      const category = await addCategory(token, name);
      onAdded(category);
      form.reset();
      setNotice(`Added ${category.name}. Select it under Add a record.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="catalogue-categories">
      <h2>Categories</h2>
      <ul>{categories.map(({ id, name }) => <li key={id}>{name}</li>)}</ul>
      <form className="catalogue-form" onSubmit={submit}>
        <label>New category name
          <input name="categoryName" maxLength={100} required disabled={busy} />
        </label>
        <button type="submit" disabled={busy}>{busy ? "Adding…" : "Add category"}</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function ManageCatalogue() {
  const token = getAuthSession()?.token;
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [recordsVersion, setRecordsVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getProductOptions(token, controller.signal)
      .then(setOptions)
      .catch((failure) => {
        if (!controller.signal.aborted) setOptionsError(failure.message);
      });
    return () => controller.abort();
  }, [token, attempt]);

  async function submit(event) {
    event.preventDefault();
    if (!options || saving) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const record = Object.fromEntries(
      Array.from(values)
        .map(([name, value]) => [name, value.trim()])
        .filter(([, value]) => value !== ""),
    );

    setError("");
    setSuccess("");
    if ([...textFields.map(([name]) => name), "description"].some((name) => !record[name])) {
      setError("Fill in all required record details.");
      return;
    }
    for (const name of ["price", "cost", "quantity", "categoryId", "artistId", "genreId"]) {
      if (name in record) record[name] = Number(record[name]);
    }

    setSaving(true);
    try {
      await addProduct(token, record);
      form.reset();
      setSuccess(`Added ${record.name} to the catalogue.`);
      setRecordsVersion((version) => version + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <h1>Catalogue</h1>
      <p>Manage stock, add new records, and remove items from the shop.</p>
      {options && (
        <Categories token={token} categories={options.categories}
          onAdded={(category) => setOptions((current) => ({
            ...current,
            categories: [...current.categories, category].sort((a, b) => a.name.localeCompare(b.name)),
          }))} />
      )}
      <details className="catalogue-add">
        <summary>Add a record</summary>
        {optionsError && (
          <div role="alert">
            <p>Could not load categories, artists, and genres. You can enter record details, but saving requires a category from the server.</p>
            <button type="button" onClick={() => {
              setOptionsError("");
              setAttempt((value) => value + 1);
            }}>Try again</button>
          </div>
        )}
        {!options && !optionsError && <p role="status">Loading catalogue options…</p>}
        <form onSubmit={submit} className="catalogue-form">
          <fieldset disabled={saving}>
            <legend>Record details</legend>
            {textFields.map(([name, label, maxLength]) => (
              <label key={name}>{label}<input name={name} maxLength={maxLength} required /></label>
            ))}
            <OptionField name="categoryId" label="Category" options={options?.categories} required />
            <OptionField name="artistId" label="Artist" options={options?.artists} />
            <OptionField name="genreId" label="Genre" options={options?.genres} />
            <label>Stock quantity<input name="quantity" type="number" min="0" max="2147483647" step="1" required /></label>
            <label>Selling price<input name="price" type="number" min="0" max="99999999.99" step="0.01" required /></label>
            <label>Cost price (optional)<input name="cost" type="number" min="0" max="99999999.99" step="0.01" /></label>
            <label>Cover image URL (optional)<input name="imageUrl" type="url" maxLength={2048} /></label>
            <label className="catalogue-form-description">
              Description<textarea name="description" rows="4" maxLength={5000} required />
            </label>
            <button type="submit" disabled={!options || saving}>{saving ? "Adding record…" : "Add record"}</button>
          </fieldset>
          {error && <p role="alert">{error}</p>}
          {success && <p role="status">{success}</p>}
        </form>
      </details>
      <CatalogueRecords token={token} version={recordsVersion} />
    </section>
  );
}
