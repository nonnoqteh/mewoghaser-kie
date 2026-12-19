import Contact from "./Contact";
import { SupportCat } from "@/components/CatIcons";
import Navid from "./Navid";
import CopyValue from "./CopyValue";
import styles from "./support.module.css";

import { publicPage } from "@/lib/publicPage";
export const metadata = publicPage("/support", "پشتیبانی | میوقصر کیه", "برای نوید از پیشنهادها و باگ‌های میوقصر کیه بنویس یا مهمونش کن به یک فنجون قهوه.");

const methods = [
  ["شماره کارت", "6219861928379360"],
  ["شماره شبا", "IR650560611828005315402601"],
  ["USDT · BSC (BEP20)", "0x12a51C9cAe93D91Fb2b3a579aC8ED9d9EF50DE7C"],
  ["TRX · TRON", "TW61xDG1JFohBzALGxK1EXUWnboi13S8f9"],
] as const;
export default function Support() {
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div>
          <h1>سلام، من نویدم!</h1>
          <p>گربهٔ برنامه‌نویس «میوقصر کیه» هستم. ایده‌ای داری یا به مشکلی برخوردی؟ همین‌جا برام بنویس.</p>
        </div>
        <Navid />
      </section>
      <section className={styles.contact} aria-label="ارتباط با نوید">
        <Contact />
      </section>
      <section className={styles.coffee}>
        <h2><SupportCat size={40} /> یه فنجون قهوه برای نوید</h2>
        <p>اگه از «میوقصر کیه» لذت بردی، می‌تونی این گربهٔ برنامه‌نویس رو مهمون یه قهوه کنی.</p>
        {["انتقال بانکی", "رمزارز"].map((name, i) => (
          <details key={name}>
            <summary>{name}<span>{i ? "USDT · TRX" : "کارت و شبا"}</span></summary>
            <div className={styles.grid}>
              {methods.slice(i * 2, i * 2 + 2).map(([label, value]) => (
                <CopyValue key={label} label={label} value={value} />
              ))}
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
