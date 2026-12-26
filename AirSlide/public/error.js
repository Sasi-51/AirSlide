const E = {
  400: ['Bad request', 'The request could not be understood.'], 401: ['Unauthorised', 'Open AirSlide again to start a new session.'],
  403: ['Access denied', 'You do not have access to this.'], 404: ['Not found', 'That page or document is unavailable in this browser.'],
  408: ['Request timed out', 'The connection was too slow.'], 413: ['File too large', 'Choose a smaller file.'],
  415: ['Unsupported file', 'Use PDF, PPT, PPTX, DOC or DOCX.'], 422: ['Processing failed', 'The document could not be converted.'],
  429: ['Too many requests', 'Wait a minute, then try again.'], 500: ['Server error', 'Something failed on the server.'],
  502: ['Bad gateway', 'The server is not responding correctly.'], 503: ['Service unavailable', 'The service is starting or busy.'],
  504: ['Gateway timeout', 'The server took too long.'], expired: ['Document expired', 'Documents are deleted after 48 hours. Upload it again.']
};
function show() { const [t, m] = E[location.hash.slice(1)] || E[404]; document.querySelector('#title').textContent = t; document.querySelector('#text').textContent = m; }
addEventListener('hashchange', show); show();
document.querySelector('#again').onclick = () => history.length > 1 ? history.back() : location.assign('/');
