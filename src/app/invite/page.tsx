import { TrialStory, InviteButton } from "@/components/Invitation";
import { CommunityRules } from "@/components/CommunityRules";
import { publicPage } from "@/lib/publicPage";

export const metadata = publicPage("/invite", "رأی‌مون یکیه؟ | میوقصر کیه", "یه داستان کوتاه دربارهٔ تولد بخون و رأی تمرینی بده.");

export default function InvitePage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-2 text-center text-2xl font-bold">میوقصر کیه؟ رأی‌مون یکیه؟</h1>
      <p className="mb-5 text-center">امتحان کن. بعد لینک رو برای دوستت بفرست و رأی‌هاتون رو با هم مقایسه کنین.</p>
      <TrialStory />
      <div className="my-4"><InviteButton /></div>
      <CommunityRules />
    </div>
  );
}
