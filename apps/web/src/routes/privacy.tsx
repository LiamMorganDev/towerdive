import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/privacy')({
  head: () => ({ meta: [{ title: 'Privacy policy | towerdive' }] }),
  component: PrivacyPage,
})

function PrivacyPage() {
  return (
    <main className="mx-auto max-w-[720px] px-4 py-8 text-fg md:px-8 md:py-12">
      <article className="space-y-7 rounded-fc bg-raised p-5 seam md:p-8">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center text-14 text-fg-sub underline underline-offset-2 hover:text-fg focus-visible:outline-accent"
        >
          ← Towerdive home
        </Link>
        <h1 className="pb-4 font-label text-32 leading-tight font-bold seam-b md:text-40">Privacy policy</h1>
        <section className="space-y-2">
          <h2 className="text-18 font-semibold">Google sign-in</h2>
          <p className="leading-relaxed text-fg-sub">
            When you sign in with Google, Towerdive receives your Google account ID, email address and verification
            status, name, and profile picture URL. We use these details to sign you in, identify your account, and show
            your account name and avatar.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-18 font-semibold">League and app data</h2>
          <p className="leading-relaxed text-fg-sub">
            When you use the desktop app, Towerdive can link your Riot ID. Towerdive also saves account preferences,
            favourites, and linked League accounts. Your League activity can be shared with players who favourite your
            profile when Status is enabled.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-18 font-semibold">Storage and sharing</h2>
          <p className="leading-relaxed text-fg-sub">
            Towerdive stores sign-in details in its account database and uses session cookies or desktop session tokens
            to keep you signed in. Authorised Towerdive administrators can access sign-in details for account support.
            Towerdive does not sell Google account data or share it with advertisers. Your account avatar may load
            directly from Google. Public League profiles and match statistics are available separately from Towerdive
            accounts. The website uses self-hosted Umami analytics to measure site visits when enabled.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-18 font-semibold">Your choices</h2>
          <p className="leading-relaxed text-fg-sub">
            Use{' '}
            <Link to="/settings" className="underline hover:text-fg">
              Settings → Account
            </Link>{' '}
            to manage linked accounts, presence, and sign-in methods, or delete your Towerdive account. Deleting your
            account removes its sign-in details, sessions, linked accounts, favourites, and settings from the account
            database.
          </p>
        </section>
      </article>
    </main>
  )
}
