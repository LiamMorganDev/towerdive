// Decision 16 A: Settings → Profile (signed in): a mini header preview, the "link in the app" note until a League
// account is linked, then the same form as the profile's drawer.
import type { Account } from '@towerdive/shared'
import { AccountAvatar } from '../account/avatar.tsx'
import { ProfileIcon, SplashBand } from '../components/riot-art.tsx'
import { CustomiseForm, FormFooter, useCustomiseDraft } from './customise-form.tsx'
import { championName, FavStack, MemberBadge, useChampions } from './look.tsx'

export function ProfileSection({ account }: { account: Account }) {
  const look = useCustomiseDraft(account.customisation)
  const champions = useChampions()
  const d = look.draft
  const me = account.primary
  return (
    <div className="p-4">
      <div className="relative isolate mb-3.5 flex gap-3 overflow-hidden rounded-fc p-3.5 seam">
        {d.splash && <SplashBand championId={d.splash.championId} skinNum={d.splash.skinNum} position="50% 30%" />}
        {me?.profileIconId != null ? (
          <ProfileIcon iconId={me.profileIconId} size={52} className="shrink-0" />
        ) : (
          <AccountAvatar account={account} size={52} />
        )}
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="font-label text-24 leading-[0.95] font-bold [overflow-wrap:anywhere]">
            {me ? me.riotId.gameName : account.displayName}
            {me && <span className="font-semibold text-fg-faint"> #{me.riotId.tagLine}</span>}
            <MemberBadge />
          </div>
          {d.bio && <p className="text-13 text-fg-sub [overflow-wrap:anywhere]">{d.bio}</p>}
          <FavStack ids={d.favChampions} names={d.favChampions.map((id) => championName(champions, id))} />
        </div>
      </div>
      {account.linked.length === 0 && (
        <p className="mb-3 text-12 text-fg-faint">
          No League account linked yet. Your look shows on your profile once you link one in the towerdive desktop app.
        </p>
      )}
      <CustomiseForm value={d} onChange={look.change} bioError={look.bioError} links={account.linked} />
      <FormFooter
        className="mt-4"
        dirty={look.dirty}
        saving={look.saving}
        confirming={false}
        onCancel={look.reset}
        onSave={() => void look.save()}
        onKeep={() => {}}
        onDiscard={look.reset}
      />
    </div>
  )
}
