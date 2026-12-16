import { demoArtist } from './data.js?v=20261209a';

const profileUrl = new URL(window.location.href);
if (!profileUrl.searchParams.has('id')) {
  profileUrl.searchParams.set('id', demoArtist.id);
  try {
    window.history.replaceState(window.history.state, '', `${profileUrl.pathname}${profileUrl.search}${profileUrl.hash}`);
  } catch {
    /* The demo still renders if the host disallows history updates. */
  }
}

const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const inputUrl = typeof input === 'string' || input instanceof URL ? input : input?.url;
  try {
    const url = new URL(inputUrl, window.location.href);
    if (url.pathname.endsWith('/api/public-profile') && url.searchParams.get('id') === demoArtist.id) {
      return new Response(JSON.stringify({ ok: true, artist: demoArtist }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    }
  } catch {
    /* Invalid requests keep their normal fetch behavior. */
  }
  return nativeFetch(input, init);
};

await import('../profile/profile.js?v=20261209bn');
