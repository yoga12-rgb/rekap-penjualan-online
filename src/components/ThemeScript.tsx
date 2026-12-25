/**
 * Inline script untuk menerapkan tema & state sidebar sebelum React hydrate (anti-FOUC & anti-layout-jump).
 * Membaca query param `theme=light|dark|system` dan `sidebar=collapsed` lalu fallback ke localStorage.
 */
export function ThemeScript() {
  const code = `(function(){try{
    var p = new URLSearchParams(window.location.search);
    var v = p.get('theme');
    var valid = (v === 'light' || v === 'dark' || v === 'system');
    if (valid) {
      try { localStorage.setItem('rajaklana_theme', v); } catch (e) {}
    } else {
      try { v = localStorage.getItem('rajaklana_theme'); } catch (e) {}
    }
    var t = (v === 'light' || v === 'dark' || v === 'system') ? v : 'system';
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = t === 'dark' || (t === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', dark);

    var s = p.get('sidebar');
    if (s === 'collapsed') {
      try { localStorage.setItem('rajaklana_sidebar', 'collapsed'); } catch (e) {}
    } else {
      try { s = localStorage.getItem('rajaklana_sidebar'); } catch (e) {}
    }
    if (s === 'collapsed') {
      document.documentElement.dataset.sidebar = 'collapsed';
    } else {
      delete document.documentElement.dataset.sidebar;
    }
  }catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
