const express = require('express');
const cors = require('cors');
const authRoutes = require('./modules/auth/auth.routes');
const cartRoutes = require('./modules/cart/cart.routes');
const productRoutes = require('./modules/products/product.routes');
const discountRoutes = require('./modules/discounts/discount.routes');
const errorHandler = require('./middlewares/errorHandler');
const { securityHeaders, uploadHeaders } = require('./middlewares/securityHeaders');
const notFound = require('./middlewares/notFound');
const invoiceRoutes = require('./modules/invoices/invoice.routes');
const orderRoutes = require('./modules/orders/orders.routes');
const deliveryRoutes = require('./modules/deliveries/delivery.routes');
const productReviewRoutes = require('./modules/reviews/reviews.routes');
const commentRoutes = require('./modules/reviews/comments.routes');
const userRoutes = require('./modules/users/user.routes');
const wishlistRoutes = require('./modules/wishlist/wishlist.routes');
const genreRoutes = require('./modules/genres/genre.routes');
const chatRoutes = require('./modules/chat/chat.routes');
const path = require('path');
const returnRoutes = require('./modules/returns/returns.routes');
const reportRoutes = require('./modules/reports/report.routes');

const app = express();

//do not tell everyone the server runs express
app.disable('x-powered-by');
app.use(securityHeaders);

app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  })
);

//json bodies over 100kb are refused with a 413 before any route sees them
//(files go through multer on the chat upload route, not through here)
app.use(express.json({ limit: '100kb' }));
//chat attachments, file names are random uuids and the headers stop them from running as pages
app.use(
  '/uploads',
  express.static(path.join(__dirname, '../uploads'), {
    dotfiles: 'deny',
    index: false,
    setHeaders: uploadHeaders,
  })
);

app.use('/api/invoices', invoiceRoutes);

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'vinyl-store-backend' });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
//ratings and comments of one record, e.g. /api/products/5/comments
app.use('/api/products/:id', productReviewRoutes);
//comment approval, only for product managers
app.use('/api/comments', commentRoutes);
//cart routes, only for logged in customers
app.use('/api/cart', cartRoutes);
//discounts on records, only for sales managers
app.use('/api/discounts', discountRoutes);
//order routes: checkout, cancel, history and status updates
app.use('/api/orders', orderRoutes);
//delivery list, only for product managers
app.use('/api/deliveries', deliveryRoutes);
//user profile, e.g. /api/users/me
app.use('/api/users', userRoutes);

app.use('/api/wishlist', wishlistRoutes);
//add and remove genres, only for product managers
app.use('/api/genres', genreRoutes);
//returns and refunds of delivered records
app.use('/api/returns', returnRoutes);

app.use('/api/chat', chatRoutes);
//revenue and profit reports, only for sales managers
app.use('/api/reports', reportRoutes);

//any request that didn't match a route above becomes a 404
app.use(notFound);

// Error handler must be last
app.use(errorHandler);

module.exports = app;
