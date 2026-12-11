// Runs before the page draws: marks the iPhone and home-screen cases, and stops page zoom.
(function () {
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var root = document.documentElement;
  if (ios) root.classList.add('is-ios');
  if (standalone) root.classList.add('standalone');

  // No zoom (house rule): iPhone Safari ignores user-scalable=no, so cancel pinch gestures too.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
    document.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false });
  });
  document.addEventListener('touchmove', function (e) { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
})();
