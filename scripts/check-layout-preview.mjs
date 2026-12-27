const { VERCEL_GIT_COMMIT_REF, VERCEL_ENV, VITE_SUKUFENI_REVIEW, DATABASE_URL, NEON_AUTH_URL } = process.env;

if (VERCEL_GIT_COMMIT_REF === 'preview/sukufeni-responsive-categories' || VITE_SUKUFENI_REVIEW === '1') {
  const database = DATABASE_URL && new URL(DATABASE_URL).hostname.split('.')[0].replace(/-pooler$/, '');
  const auth = NEON_AUTH_URL && new URL(NEON_AUTH_URL).hostname.split('.')[0];
  if (VERCEL_ENV !== 'preview' || VITE_SUKUFENI_REVIEW !== '1' ||
      database !== 'ep-summer-sky-bb1bxuz8' || auth !== database) {
    throw new Error('The layout review requires the isolated SukuFeni Neon preview branch.');
  }
}
