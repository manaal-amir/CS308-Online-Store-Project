import { useState } from "react";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import CatalogRecords from "../components/records/catalogRecords.jsx";
import "../styles/home.css";
import "../styles/catalog.css";

export default function Shop() {
  const isNewArrivals = new URLSearchParams(window.location.search).get("sort") === "newest";
  const [selectedGenres, setSelectedGenres] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  // Genres and formats come from the loaded products, so records and genres that
  // product managers add or remove show up here without a code change.
  const [{ genres, categories, priceCeiling }, setCatalogueFilters] = useState({
    genres: [],
    categories: [],
    priceCeiling: 0,
  });
  const [stockStatus, setStockStatus] = useState("all");
  //on phones the filters sit behind a button so the records are the first thing people see
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedMaxPrice, setSelectedMaxPrice] = useState(null);
  const maxPrice = Math.min(selectedMaxPrice ?? priceCeiling, priceCeiling);
  // A genre that was ticked and then removed no longer filters anything.
  const activeGenres = selectedGenres.filter((genre) => genres.includes(genre));
  const activeFilterCount =
    activeGenres.length +
    selectedCategories.length +
    (stockStatus !== "all" ? 1 : 0) +
    (selectedMaxPrice != null && selectedMaxPrice < priceCeiling ? 1 : 0);
  const [searchQuery, setSearchQuery] = useState(
    () => new URLSearchParams(window.location.search).get("search") || "",
  );
  const [sort, setSort] = useState("newest");
  const [expanded, setExpanded] = useState({
    genre: true,
    format: true,
    condition: true,
    price: true,
  });

  function clearSearch() {
    if (!searchQuery) return;

    setSearchQuery("");
    const url = new URL(window.location.href);
    url.searchParams.delete("search");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    window.dispatchEvent(new Event("catalog:search-cleared"));
  }

  function toggleGenre(genre) {
    setSelectedGenres((current) =>
      current.includes(genre)
        ? current.filter((item) => item !== genre)
        : [...current, genre],
    );
  }

  function toggleSection(name) {
    setExpanded((current) => ({ ...current, [name]: !current[name] }));
  }

  function clearFilters() {
    setSelectedGenres([]);
    setSelectedCategories([]);
    setStockStatus("all");
    setSelectedMaxPrice(null);
  }

  function toggleCategory(category) {
    setSelectedCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  }

  return (
    <div className="vinyl-site catalog-site">
      <NavBar />
      <main className="shop-page">
        <div className="catalog-heading">
          <div>
            <h1>{searchQuery ? "Search Results" : isNewArrivals ? "New Arrivals" : "All Records"}</h1>
            {searchQuery && (
              <p className="catalog-search-summary">
                Results for “{searchQuery}”{" "}
                <button type="button" className="clear-search" onClick={clearSearch}>
                  Clear search
                </button>
              </p>
            )}
          </div>
          <div className="catalog-tools">
            <label htmlFor="record-sort">Sort by</label>
            <select
              id="record-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="newest">Newest</option>
              <option value="popularity">Popularity</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
              <option value="name">Name</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          className="filters-toggle"
          aria-expanded={filtersOpen}
          aria-controls="record-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          {filtersOpen ? "Hide filters" : "Filters"}
          {activeFilterCount > 0 && <span className="filters-count">{activeFilterCount}</span>}
        </button>

        <div className="catalog-layout">
          <aside
            id="record-filters"
            className={`catalog-sidebar${filtersOpen ? " is-open" : ""}`}
            aria-label="Record filters"
          >
            <FilterGroup
              title="Genre"
              open={expanded.genre}
              onToggle={() => toggleSection("genre")}
            >
              <div className="genre-filter-list">
                {genres.map((genre) => (
                  <label key={genre}>
                    <input
                      type="checkbox"
                      checked={selectedGenres.includes(genre)}
                      onChange={() => toggleGenre(genre)}
                    />
                    {genre}
                  </label>
                ))}
              </div>
            </FilterGroup>
            <FilterGroup
              title="Format"
              open={expanded.format}
              onToggle={() => toggleSection("format")}
            >
              <div className="genre-filter-list">
                {categories.map((category) => (
                  <label key={category}>
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes(category)}
                      onChange={() => toggleCategory(category)}
                    />
                    {category}
                  </label>
                ))}
              </div>
            </FilterGroup>
            <FilterGroup
              title="Condition"
              open={expanded.condition}
              onToggle={() => toggleSection("condition")}
            >
              <div className="genre-filter-list">
                <label>
                  <input
                    type="radio"
                    name="stock-status"
                    checked={stockStatus === "all"}
                    onChange={() => setStockStatus("all")}
                  />
                  All products
                </label>
                <label>
                  <input
                    type="radio"
                    name="stock-status"
                    checked={stockStatus === "in-stock"}
                    onChange={() => setStockStatus("in-stock")}
                  />
                  In stock
                </label>
                <label>
                  <input
                    type="radio"
                    name="stock-status"
                    checked={stockStatus === "out-of-stock"}
                    onChange={() => setStockStatus("out-of-stock")}
                  />
                  Out of stock
                </label>
              </div>
            </FilterGroup>
            <FilterGroup
              title="Price"
              open={expanded.price}
              onToggle={() => toggleSection("price")}
            >
              <div className="price-filter">
                <label htmlFor="max-price">Maximum price: ₺{maxPrice.toLocaleString("tr-TR")}</label>
                <input
                  id="max-price"
                  type="range"
                  min="0"
                  max={priceCeiling}
                  step="0.01"
                  value={maxPrice}
                  disabled={priceCeiling === 0}
                  onChange={(event) => {
                    const price = Number(event.target.value);
                    setSelectedMaxPrice(price === priceCeiling ? null : price);
                  }}
                />
              </div>
            </FilterGroup>
            <button className="clear-filters" type="button" onClick={clearFilters}>
              Clear Filters
            </button>
          </aside>
          <CatalogRecords
            genres={activeGenres}
            categories={selectedCategories}
            onCatalogueLoaded={setCatalogueFilters}
            stockStatus={stockStatus}
            maxPrice={maxPrice}
            sort={sort}
            search={searchQuery}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}

function FilterGroup({ title, open, onToggle, children }) {
  return (
    <section className="filter-group">
      <button
        className="filter-heading"
        type="button"
        aria-expanded={open}
        onClick={onToggle}
      >
        {title}<span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="filter-content">{children}</div>}
    </section>
  );
}
