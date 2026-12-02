# Catalogue images

The normal database seed loads image URLs from
[`product-images.json`](../../vinyl-store/backend/prisma/data/product-images.json).
It matches seeded products by serial number and name, fills missing URLs on
existing products, and preserves covers already set.

Run the usual seed command from the backend folder after applying migrations.

```powershell
npx prisma@5 db seed
```

The storefront reads each product's `imageUrl` from the API. Deploy the frontend
to serve the six generated accessory and turntable images under
`/product-images/`. Deployments that already run the seed need no separate
image import.
