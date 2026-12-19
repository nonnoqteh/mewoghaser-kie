import { connected } from "@/lib/client";
import { ShieldCheck } from "./CatIcons";

export function CommunityRules({ expanded = false }: { expanded?: boolean }) {
  return (
    <details
      open={expanded}
      className="my-3 rounded-2xl bg-[var(--bg-soft)] px-3 py-2 text-sm font-normal leading-7"
    >
      <summary className="cursor-pointer font-bold">
        <ShieldCheck size={26} className="inline-block mx-1 align-middle" />
        قوانین و حریم خصوصی
      </summary>
      <ul className="mt-2 list-disc ps-5 space-y-2">
        <li>با نام مستعار بنویس. نام پیشی کنار داستان‌ها، نظرها و پاسخ‌هات نمایش داده می‌شه. با تغییر نام، نوشته‌های قبلیِ دارای نام هم به‌روز می‌شن.</li>
        <li>
          مسئولیت اطلاعاتی که در داستان، نظر یا پاسخ منتشر می‌کنی با خودته. حتی
          با اسم مستعار هم ممکنه از روی جزئیات شناخته بشی.
        </li>
        <li>
          اسم واقعی، شماره تماس، نشانی، شناسهٔ شبکه‌های اجتماعی و اطلاعات مالی
          خودت یا دیگران رو ننویس. قبل از ارسال، جزئیات قابل شناسایی رو تغییر
          بده.
        </li>
        <li>
          پیام خصوصی یا راز دیگران رو بدون رضایتشون منتشر نکن. ممکنه کسی از
          نوشته‌ات عکس بگیره یا اون رو بازنشر کنه.
        </li>
        <li>
          دربارهٔ رفتارها نظر بده. توهین، تهدید، آزار، نفرت‌پراکنی و دعوت به
          حمله به دیگران ممنوعه.
        </li>
        <li>
          خودت رو جای شخص دیگه جا نزن و تبلیغ، هرزنامه یا لینک فریبنده نفرست.
        </li>
        {connected && (
          <li>
            برای شمارش بازدیدها و کاربران فعال، تعداد بازدیدت با شناسه‌ای که هر
            روز عوض می‌شه تا ۳۰ روز نگهداری می‌شه. آدرس صفحه و نامت توی این آمار
            ثبت نمی‌شن.
          </li>
        )}
      </ul>
    </details>
  );
}
