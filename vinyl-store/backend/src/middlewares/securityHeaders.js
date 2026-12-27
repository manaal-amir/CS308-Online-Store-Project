//basic security headers for every api response, written by hand so no new package is needed
//nosniff: the browser must use the content type we send and not guess one
//DENY: the api can not be shown inside a frame on another site (clickjacking)
//no-referrer: links in api answers do not leak the page address
function securityHeaders(req, res, next) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'no-referrer');
  next();
}

//extra headers for chat attachments in /uploads
//sandbox stops a file from running scripts even if a browser opens it as a page
//pdfs are always downloaded instead, because the browser pdf viewer does not open in a sandbox
function uploadHeaders(res, filePath) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  if (filePath.toLowerCase().endsWith('.pdf')) {
    res.set('Content-Disposition', 'attachment');
  } else {
    res.set(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self'; media-src 'self'; sandbox"
    );
  }
}

module.exports = { securityHeaders, uploadHeaders };
