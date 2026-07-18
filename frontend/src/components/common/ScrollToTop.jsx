import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

// React Router does not reset scroll position on route change by itself —
// if you were scrolled down on the previous page, the next page mounts at
// that same scroll position instead of at the top. This is why Team /
// Research / Careers were opening "at the bottom" instead of the top.
// Rendering this once near the top of the app (inside the Router) fixes it
// for every route, not just these three pages.
const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
};

export default ScrollToTop;