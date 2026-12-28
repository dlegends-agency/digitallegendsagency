// Shown for addresses that do not exist. The server sends these with a 404 status (functions/_middleware.js).
export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center bg-ink px-4 text-center">
      <div>
        <p className="text-sm font-semibold text-pink">404</p>
        <h1 className="mt-3 text-4xl font-bold tracking-[-0.04em] text-snow md:text-6xl">Page not found</h1>
        <p className="mt-4 text-snow/65">The page you are looking for has moved or no longer exists.</p>
        <p className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="/" className="pill-white rounded-full px-6 py-3 text-sm font-semibold">Go to the home page</a>
          <a href="/blog" className="glass rounded-full px-6 py-3 text-sm font-semibold text-snow">Read the blog</a>
        </p>
      </div>
    </main>
  )
}
