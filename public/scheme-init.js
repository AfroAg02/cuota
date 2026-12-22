// Tema inicial sin parpadeo; la app lo ajusta enseguida según sus preferencias.
document.documentElement.dataset.scheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
