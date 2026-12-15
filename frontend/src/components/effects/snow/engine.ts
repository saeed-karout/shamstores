// frontend/src/components/effects/snow/engine.ts
//
// محرّك الثلج: ندفٌ تهطل، تتراكم على الحافة العليا للبطاقات الحقيقية، يجرفها
// المؤشّر أو الإصبع، ثمّ تعود لتتراكم. بلا مكتبة.
//
// **لوحتان لا واحدة:**
//   • لوحة الهطول — `fixed` بحجم الشاشة: الندف وحبيبات الجرف.
//   • لوحة التراكم — `absolute` داخل الصفحة، أطول من الشاشة بهامشٍ فوقها
//     وتحتها. لو كانت ثابتةً كالأولى لتأخّرت إطاراً عن التمرير، فيرتجف الثلج
//     فوق بطاقاته — والمتصفّح يمرّر على خيطٍ منفصل لا تلحقه جافاسكربت.
//     وهي هنا تتحرّك مع الصفحة نفسها، ويُعاد وضعها حين يقترب التمرير من حدّها.
//
// **التراكم خريطةُ ارتفاعات:** لكل بطاقة عمودٌ كل `STEP` بكسل. الندفة تضيف،
// والمؤشّر يطرح، والزائد عن زاوية الاستقرار ينهار إلى جاره.
//
// **والحروف سطوحٌ أيضاً:** يُرسم السطر على لوحةٍ خفيّة بخطّه نفسه ويُقرأ أعلى
// حبرٍ في كل عمود، فيستقرّ الثلج على رؤوس الحروف لا على صندوق النصّ.
//
// **يُقرأ على الفاتح والداكن معاً:** أكثر متاجرنا فاتحة، والأبيض على الأبيض لا
// يُرى. فلكل ندفةٍ حافّةٌ زرقاء باردة، ولكل كومةٍ ظلٌّ من اللون نفسه — يختفيان
// على الداكن ويرسمان الشكل على الفاتح.

const STEP = 4;
/** أعمدة الحروف أدقّ: رأس الألف أعرض من عمودَي بطاقةٍ بقليل */
const TEXT_STEP = 2;
/** خطٌّ أصغر من هذا يُقرأ ولا يُزيَّن */
const MIN_TEXT_SIZE = 20;
/** زمن اقتراب الكومة من ارتفاعها الكامل بلا تدخّل (ثوانٍ) */
const GROW_TIME = 11;
/** أقصى فرقٍ بين عمودين متجاورين قبل أن ينهار الأعلى */
const REPOSE = 3.2;
const MAX_GRAINS = 220;
const BANK_FRAME_MS = 33;
/** نصف قطر الجرف حول المؤشّر */
const BRUSH = 24;

export interface SnowOptions {
  /** العناصر التي يستقرّ عليها الثلج */
  surfaces: string;
  /** عناوين كبيرة يستقرّ الثلج على حروفها نفسها */
  texts?: string;
  /** أقصى ارتفاعٍ للكومة بالبكسل */
  maxDepth?: number;
  /** تحت الرؤوس الثابتة والنوافذ، وفوق المحتوى */
  zIndex?: number;
}

interface Flake {
  x: number;
  y: number;
  /** ٠ بعيدة … ١ قريبة */
  depth: number;
  size: number;
  fall: number;
  phase: number;
  vx: number;
}

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
}

interface Bank {
  el: HTMLElement;
  /** عرض العمود */
  step: number;
  /** سطرُ نصٍّ لا بطاقة */
  text: boolean;
  /** موضع السطر داخل عنصره */
  dx: number;
  dy: number;
  /** هنا ينقطع السطح: قفزةٌ من حرفٍ إلى آخر (للنصّ وحده) */
  cut: Uint8Array | null;
  w: number;
  h: number;
  angle: number;
  radius: number;
  cols: Float32Array;
  /** شكل الكومة المكتملة: تلالٌ غير منتظمة تذوب عند الأركان */
  target: Float32Array;
  /** نزول الحافة عند الركن المستدير */
  edge: Float32Array;
  /** كم يتدلّى الثلج تحت الحافة */
  lip: Float32Array;
  visible: boolean;
  seenAt: number;
  /** الركن العلويّ الأيسر بإحداثيات الشاشة */
  ox: number;
  oy: number;
  cos: number;
  sin: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

const makeBank = (el: HTMLElement, seenAt: number): Bank => {
  const none = new Float32Array(0);
  return {
    el, step: STEP, text: false, dx: 0, dy: 0, cut: null,
    w: 0, h: 0, angle: 0, radius: 0, cols: none, target: none, edge: none, lip: none,
    visible: false, seenAt, ox: 0, oy: 0, cos: 1, sin: 0
  };
};

interface TextLine {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  css: CSSStyleDeclaration;
}

/** أسطر العنصر كما كسرها المتصفّح فعلاً — العنوان سطرٌ على الحاسوب واثنان على الجوال */
const readLines = (el: HTMLElement): TextLine[] => {
  const lines: TextLine[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const css = getComputedStyle(node.parentElement || el);
    let line: TextLine | null = null;
    for (const word of node.data.matchAll(/\S+/g)) {
      range.setStart(node, word.index!);
      range.setEnd(node, word.index! + word[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      if (line && Math.abs(line.top - r.top) < r.height / 2) {
        line.text += ` ${word[0]}`;
        line.left = Math.min(line.left, r.left);
        line.right = Math.max(line.right, r.right);
      } else {
        line = { text: word[0], left: r.left, top: r.top, right: r.right, bottom: r.bottom, css };
        lines.push(line);
      }
    }
  }
  return lines;
};

const makeSprite = (soft: boolean): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  if (soft) {
    g.addColorStop(0, 'rgba(216,230,246,0.85)');
    g.addColorStop(0.45, 'rgba(200,219,240,0.45)');
    g.addColorStop(1, 'rgba(190,212,236,0)');
  } else {
    // مركزٌ مائلٌ إلى الزرقة لا أبيض صافٍ: الأبيض المحاط بحافّةٍ داكنة يبدو
    // على الخلفية الفاتحة فقاعةً لا ندفة
    g.addColorStop(0, 'rgba(226,237,249,1)');
    g.addColorStop(0.45, 'rgba(206,223,242,0.95)');
    g.addColorStop(0.75, 'rgba(178,203,231,0.45)');
    g.addColorStop(1, 'rgba(170,197,228,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return c;
};

export class SnowEngine {
  private readonly opts: Required<SnowOptions>;
  private readonly host = document.createElement('div');
  private readonly sky = document.createElement('canvas');
  private readonly ground = document.createElement('canvas');
  private readonly skyCtx = this.sky.getContext('2d')!;
  private readonly groundCtx = this.ground.getContext('2d')!;
  private readonly crisp = makeSprite(false);
  private readonly soft = makeSprite(true);
  private readonly root = document.getElementById('root') || document.body;

  private readonly banks = new Map<HTMLElement, Bank>();
  /** لكل عنوانٍ أسطره، ونصُّه حين قيس */
  private readonly headings = new Map<HTMLElement, { content: string; lines: Bank[] }>();
  /** البطاقات والأسطر معاً — ما تمرّ عليه حلقة الإطار */
  private all: Bank[] = [];
  private flakes: Flake[] = [];
  private grains: Grain[] = [];

  private vw = 0;
  private vh = 0;
  private dpr = 1;
  private groundTop = 0;
  private groundH = 0;
  private lastScroll = window.scrollY;

  private raf = 0;
  private last = 0;
  private time = 0;
  private sinceBankDraw = 0;
  private groundDirty = true;
  private slowFrames = 0;
  private density = 1;

  private pointer: { x: number; y: number; vx: number; vy: number; at: number } | null = null;

  private rescanTimer = 0;
  private readonly io: IntersectionObserver;
  private readonly ro: ResizeObserver;
  private readonly mo: MutationObserver;

  constructor(options: SnowOptions) {
    this.opts = {
      surfaces: options.surfaces,
      texts: options.texts ?? '',
      maxDepth: options.maxDepth ?? 20,
      zIndex: options.zIndex ?? 20
    };

    const z = this.opts.zIndex;
    this.host.setAttribute('aria-hidden', 'true');
    this.sky.setAttribute('aria-hidden', 'true');
    this.host.style.cssText = `position:absolute;top:0;left:0;width:100%;overflow:hidden;pointer-events:none;z-index:${z}`;
    this.ground.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;max-width:none';
    this.sky.style.cssText = `position:fixed;top:0;left:0;pointer-events:none;max-width:none;z-index:${z}`;
    this.host.appendChild(this.ground);

    this.io = new IntersectionObserver(this.onIntersect, { rootMargin: '50% 0px' });
    this.ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === this.root) {
          this.fitHost();
          continue;
        }
        const el = entry.target as HTMLElement;
        const bank = this.banks.get(el);
        if (bank) this.shape(bank);
        else if (this.headings.has(el)) this.shapeText(el);
      }
    });
    this.mo = new MutationObserver(() => {
      // صفحات المتجر تبدّل شبكتها مع كل تصفية — مسحٌ واحد بعد أن تهدأ
      if (!this.rescanTimer) this.rescanTimer = window.setTimeout(this.scan, 250);
    });
  }

  start(): void {
    document.body.append(this.host, this.sky);
    this.resize();
    this.scan();
    // قياس الحروف قبل وصول خطّ الموقع قياسٌ لخطٍّ آخر
    document.fonts?.ready.then(() => this.headings.forEach((_h, el) => this.shapeText(el))).catch(() => undefined);
    this.ro.observe(this.root);
    this.mo.observe(this.root, { childList: true, subtree: true });
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    window.addEventListener('pointerdown', this.onPointer, { passive: true });
    // اللمس يُقرأ من أحداثه لا من المؤشّر: `pointercancel` يقطع المؤشّر لحظة
    // يبدأ التمرير، والإصبع الممرِّر هو من يجرف الثلج على الجوال
    window.addEventListener('touchmove', this.onTouch, { passive: true });
    window.addEventListener('touchend', this.onLeave, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onLeave);
    this.onVisibility();
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    window.clearTimeout(this.rescanTimer);
    this.io.disconnect();
    this.ro.disconnect();
    this.mo.disconnect();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pointermove', this.onPointer);
    window.removeEventListener('pointerdown', this.onPointer);
    window.removeEventListener('touchmove', this.onTouch);
    window.removeEventListener('touchend', this.onLeave);
    document.documentElement.removeEventListener('pointerleave', this.onLeave);
    this.banks.clear();
    this.headings.clear();
    this.all = [];
    this.host.remove();
    this.sky.remove();
  }

  // ==================== السطوح ====================

  private readonly scan = (): void => {
    this.rescanTimer = 0;
    this.fitHost();
    const found = new Set(document.querySelectorAll<HTMLElement>(this.opts.surfaces));
    this.banks.forEach((_bank, el) => {
      if (found.has(el)) return;
      this.banks.delete(el);
      this.io.unobserve(el);
      this.ro.unobserve(el);
      this.groundDirty = true;
    });
    found.forEach((el) => {
      if (this.banks.has(el)) return;
      const bank = makeBank(el, this.time);
      this.banks.set(el, bank);
      this.shape(bank);
      this.io.observe(el);
      this.ro.observe(el);
    });
    this.scanTexts();
    this.collect();
  };

  private collect(): void {
    this.all = [...this.banks.values()];
    this.headings.forEach((h) => this.all.push(...h.lines));
    this.groundDirty = true;
  }

  private scanTexts(): void {
    if (!this.opts.texts) return;
    const found = new Set(document.querySelectorAll<HTMLElement>(this.opts.texts));
    this.headings.forEach((_h, el) => {
      if (found.has(el)) return;
      this.headings.delete(el);
      this.io.unobserve(el);
      this.ro.unobserve(el);
    });
    found.forEach((el) => {
      const known = this.headings.get(el);
      if (known) {
        // تبديل اللغة يغيّر الاسم داخل العنصر نفسه
        if (known.content !== el.textContent) this.shapeText(el);
        return;
      }
      this.headings.set(el, { content: '', lines: [] });
      this.shapeText(el);
      this.io.observe(el);
      this.ro.observe(el);
    });
  }

  private shapeText(el: HTMLElement): void {
    const heading = this.headings.get(el);
    if (!heading) return;
    const before = heading.lines[0];
    const box = el.getBoundingClientRect();
    heading.content = el.textContent || '';
    heading.lines = [];
    for (const line of readLines(el)) {
      const bank = this.shapeLine(el, line, box);
      if (!bank) continue;
      bank.visible = before ? before.visible : box.bottom > 0 && box.top < this.vh;
      heading.lines.push(bank);
    }
    this.collect();
  }

  /** يرسم السطر على لوحةٍ خفيّة ويقرأ منها قمم حروفه */
  private shapeLine(el: HTMLElement, line: TextLine, box: DOMRect): Bank | null {
    const { css } = line;
    const size = parseFloat(css.fontSize);
    const w = line.right - line.left;
    const h = line.bottom - line.top;
    if (size < MIN_TEXT_SIZE || w < 20) return null;

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    if ('letterSpacing' in ctx && css.letterSpacing !== 'normal') {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = css.letterSpacing;
    }
    ctx.direction = css.direction === 'rtl' ? 'rtl' : 'ltr';
    ctx.textAlign = 'left';
    const m = ctx.measureText(line.text);
    if (!m.width) return null;
    // يُشدّ إلى العرض الذي رسمه المتصفّح فعلاً: فرق بكسلٍ يتراكم على طول السطر
    ctx.setTransform((scale * w) / m.width, 0, 0, scale, 0, 0);
    ctx.fillText(line.text, 0, m.fontBoundingBoxAscent ?? size);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

    const n = Math.floor(w / TEXT_STEP) + 1;
    const edge = new Float32Array(n);
    const ink = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const px = Math.min(width - 1, i * TEXT_STEP * scale);
      for (let y = 0; y < height; y++) {
        if (data[(y * width + px) * 4 + 3] < 128) continue;
        edge[i] = y / scale;
        ink[i] = 1;
        break;
      }
    }

    const bank = makeBank(el, this.time);
    Object.assign(bank, {
      step: TEXT_STEP, text: true, w, h, dx: line.left - box.left, dy: line.top - box.top,
      edge, cut: new Uint8Array(n), cols: new Float32Array(n), target: new Float32Array(n),
      lip: new Float32Array(n).fill(1.2)
    });
    // كل قمّةٍ متّصلة كومةٌ وحدها: عريضةٌ فوق الكاف، وقلنسوةٌ صغيرة فوق الألف
    const peak = clamp(3 + size * 0.14, 5.5, 11);
    let i = 0;
    while (i < n) {
      if (!ink[i]) {
        i++;
        continue;
      }
      const a = i;
      do i++;
      while (i < n && ink[i] && Math.abs(edge[i] - edge[i - 1]) <= TEXT_STEP * 1.1);
      bank.cut![a] = 1;
      const count = i - a;
      if (count < 3) continue;
      const span = count * TEXT_STEP;
      // وصلةٌ ضيّقة بين حرفين أعلى منها: ثلجٌ فيها يسدّ فراغ الكلمة فتصعب قراءتها
      const walled =
        a > 0 && i < n && ink[a - 1] && ink[i] && edge[a - 1] < edge[a] && edge[i] < edge[i - 1];
      if (walled && span < size * 0.45) continue;
      const top = Math.min(peak, 2 + span * 0.36);
      const taper = Math.min(span / 2, 9);
      for (let k = a; k < i; k++) {
        const inner = (Math.min(k - a, i - 1 - k) + 0.5) * TEXT_STEP;
        const dome = Math.sqrt(clamp(inner / taper, 0, 1));
        bank.target[k] = top * dome * (0.86 + 0.14 * Math.sin(k * 0.33 + a));
      }
    }
    return bank;
  }

  /** يبني أعمدة السطح من قياسه — ويُبقي ما تراكم عليه */
  private shape(bank: Bank): void {
    const { el } = bank;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w < 40 || h < 20) {
      bank.w = 0;
      return;
    }
    bank.h = h;
    if (bank.w === w) return;

    const css = getComputedStyle(el);
    // إطار الهاتف في الصفحة الرئيسية مائل: الميل على الغلاف والاستدارة على ابنه
    const matrix = css.transform === 'none' ? null : new DOMMatrixReadOnly(css.transform);
    const angle = matrix ? Math.atan2(matrix.b, matrix.a) : 0;
    bank.angle = Math.abs(angle) < 0.01 ? 0 : angle;
    bank.cos = Math.cos(bank.angle);
    bank.sin = Math.sin(bank.angle);
    const child = el.firstElementChild;
    const own = parseFloat(css.borderTopLeftRadius) || 0;
    const radius = own || (bank.angle && child ? parseFloat(getComputedStyle(child).borderTopLeftRadius) || 0 : 0);
    bank.radius = Math.min(radius, w / 2, h / 2);
    bank.w = w;

    const n = Math.floor(w / STEP) + 1;
    const old = bank.cols;
    bank.cols = new Float32Array(n);
    bank.target = new Float32Array(n);
    bank.edge = new Float32Array(n);
    bank.lip = new Float32Array(n);

    const peak = clamp(9 + w * 0.04, 10, this.opts.maxDepth);
    const seed = Math.random() * 100;
    const r = bank.radius;
    for (let i = 0; i < n; i++) {
      const x = i * STEP;
      const inner = Math.min(x, w - x);
      const hills =
        0.66 + 0.2 * Math.sin(x * 0.021 + seed) + 0.1 * Math.sin(x * 0.057 + seed * 2.3) + 0.05 * Math.sin(x * 0.16 + seed);
      bank.edge[i] = inner < r ? r - Math.sqrt(Math.max(0, r * r - (r - inner) * (r - inner))) : 0;
      // لا يقف الثلج على منحدر الركن: يبدأ من حيث تستوي الحافة تقريباً
      bank.target[i] = peak * hills * smooth((inner - r * 0.22) / (r * 0.55 + 10));
      bank.lip[i] = 1.5 + 2.6 * Math.max(0, Math.sin(x * 0.083 + seed * 1.7)) + 1.4 * Math.max(0, Math.sin(x * 0.19 + seed));
      if (old.length) bank.cols[i] = Math.min(old[Math.min(i, old.length - 1)], bank.target[i]);
    }
    if (bank.angle) this.occlude(bank);
    this.groundDirty = true;
  }

  /** سطحٌ مائل يغطّي بعضه عنصرٌ فوقه (هاتفٌ أمام هاتف): لا ثلج على المغطّى */
  private occlude(bank: Bank): void {
    this.place(bank);
    for (let i = 0; i < bank.target.length; i += 2) {
      const lx = i * STEP;
      const ly = bank.edge[i] + 6;
      const hit = document.elementFromPoint(
        bank.ox + lx * bank.cos - ly * bank.sin,
        bank.oy + lx * bank.sin + ly * bank.cos
      );
      if (!hit || bank.el.contains(hit) || hit.contains(bank.el)) continue;
      for (let k = -2; k <= 2; k++) {
        if (i + k >= 0 && i + k < bank.target.length) bank.target[i + k] = 0;
      }
    }
  }

  private readonly onIntersect = (entries: IntersectionObserverEntry[]): void => {
    for (const entry of entries) {
      const el = entry.target as HTMLElement;
      const bank = this.banks.get(el);
      for (const b of bank ? [bank] : this.headings.get(el)?.lines ?? []) {
        if (entry.isIntersecting && !b.visible) {
          // الثلج لا يتوقّف لأن أحداً لا ينظر: ما فات من الوقت يُضاف دفعةً واحدة
          this.grow(b, Math.min(this.time - b.seenAt, GROW_TIME * 2));
        }
        if (!entry.isIntersecting) b.seenAt = this.time;
        b.visible = entry.isIntersecting;
      }
      this.groundDirty = true;
    }
  };

  /** يقرأ موضع السطح الآن — ويُخبر إن تحرّك داخل الصفحة (رفعُ بطاقةٍ أو طفو) */
  private place(bank: Bank): boolean {
    const r = bank.el.getBoundingClientRect();
    let ox = r.left + bank.dx;
    let oy = r.top + bank.dy;
    if (bank.angle) {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      ox = cx - (bank.w / 2) * bank.cos + (bank.h / 2) * bank.sin;
      oy = cy - (bank.w / 2) * bank.sin - (bank.h / 2) * bank.cos;
    }
    const moved =
      Math.abs(ox - bank.ox) > 0.2 || Math.abs(oy + window.scrollY - (bank.oy + this.lastScroll)) > 0.2;
    bank.ox = ox;
    bank.oy = oy;
    return moved;
  }

  // ==================== القياس ====================

  private readonly resize = (): void => {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    // شريط العنوان على الجوال يظهر ويختفي مع التمرير فيغيّر الارتفاع وحده —
    // وإعادةُ إنشاء اللوحتين عندها ومضةٌ تُرى. يُكتفى بما هو أكبر
    if (vw === this.vw && vh <= this.vh && this.vh - vh < 140) return;
    this.vw = vw;
    this.vh = vh;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    // الندف ناعمة الحواف أصلاً: دقّةٌ مضاعفة لها كلفةٌ بلا فرقٍ يُرى
    const skyDpr = Math.min(this.dpr, 1.5);
    this.sky.width = Math.round(vw * skyDpr);
    this.sky.height = Math.round(vh * skyDpr);
    this.sky.style.width = `${vw}px`;
    this.sky.style.height = `${vh}px`;
    this.skyCtx.setTransform(skyDpr, 0, 0, skyDpr, 0, 0);

    this.groundH = Math.round(vh * 2);
    this.ground.width = Math.round(vw * this.dpr);
    this.ground.height = Math.round(this.groundH * this.dpr);
    this.ground.style.width = `${vw}px`;
    this.ground.style.height = `${this.groundH}px`;
    this.fitHost();
    this.anchorGround(true);
    this.populate();
  };

  /** بارتفاع الصفحة لا أكثر — وإلا مدّت اللوحةُ التمريرَ تحت التذييل */
  private fitHost(): void {
    const bottom = this.root.getBoundingClientRect().bottom + window.scrollY;
    this.host.style.height = `${Math.max(0, Math.round(bottom))}px`;
  }

  private anchorGround(force = false): void {
    const y = window.scrollY;
    const above = y - this.groundTop;
    const below = this.groundTop + this.groundH - (y + this.vh);
    const margin = this.vh * 0.12;
    const safe = above >= 0 && (above > margin || this.groundTop === 0) && below > margin;
    if (safe && !force) return;
    const next = Math.max(0, Math.round(y - this.vh / 2));
    if (next === this.groundTop && !force) return;
    this.groundTop = next;
    this.ground.style.transform = `translate3d(0,${next}px,0)`;
    this.groundDirty = true;
  }

  private populate(): void {
    const want = Math.round(clamp((this.vw * this.vh) / 9500, 34, 150) * this.density);
    while (this.flakes.length < want) this.flakes.push(this.makeFlake());
    this.flakes.length = want;
  }

  private makeFlake(): Flake {
    // التربيع يجعل أكثرها بعيداً صغيراً، وقليلَها قريباً كبيراً — فيُرى العمق
    const depth = Math.random() ** 2;
    return {
      x: Math.random() * this.vw,
      y: Math.random() * this.vh,
      depth,
      size: 3.2 + depth * 7,
      fall: 26 + depth * 62 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
      vx: 0
    };
  }

  // ==================== المؤشّر ====================

  private readonly onPointer = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && e.type === 'pointermove') return;
    this.sweepTo(e.clientX, e.clientY, e.type === 'pointerdown');
  };

  private readonly onTouch = (e: TouchEvent): void => {
    const t = e.touches[0];
    if (t) this.sweepTo(t.clientX, t.clientY, false);
  };

  private readonly onLeave = (): void => {
    this.pointer = null;
  };

  private sweepTo(x: number, y: number, press: boolean): void {
    const now = performance.now();
    const prev = this.pointer;
    if (press || !prev || now - prev.at > 160) {
      this.pointer = { x, y, vx: 0, vy: 0, at: now };
      this.carve(x, y, 0, 0);
      return;
    }
    const dt = Math.max(0.008, (now - prev.at) / 1000);
    const dx = x - prev.x;
    const dy = y - prev.y;
    const vx = clamp(dx / dt, -1400, 1400);
    const vy = clamp(dy / dt, -1400, 1400);
    // المؤشّر السريع يقفز عشرات البكسلات بين حدثين — يُقطع الطريق خطواتٍ
    // وإلا ترك خلفه جزراً لم يمسّها
    const steps = clamp(Math.ceil(Math.hypot(dx, dy) / 12), 1, 60);
    for (let s = 1; s <= steps; s++) this.carve(prev.x + (dx * s) / steps, prev.y + (dy * s) / steps, vx, vy);
    this.pointer = { x, y, vx, vy, at: now };
  }

  private carve(px: number, py: number, vx: number, vy: number): void {
    this.all.forEach((bank) => {
      if (!bank.visible || !bank.w) return;
      const dx = px - bank.ox;
      const dy = py - bank.oy;
      const lx = dx * bank.cos + dy * bank.sin;
      const ly = -dx * bank.sin + dy * bank.cos;
      if (lx < -BRUSH || lx > bank.w + BRUSH || ly < -this.opts.maxDepth * 1.7 - BRUSH || ly > (bank.text ? bank.h : bank.radius) + BRUSH) return;

      const from = Math.max(0, Math.floor((lx - BRUSH) / bank.step));
      const to = Math.min(bank.cols.length - 1, Math.ceil((lx + BRUSH) / bank.step));
      let removed = 0;
      for (let i = from; i <= to; i++) {
        const height = bank.cols[i];
        if (height < 0.3) continue;
        const ddx = (i * bank.step - lx) / BRUSH;
        // المسافة إلى جسم الكومة لا إلى قاعدتها: لمس القمّة يكفي
        const ddy = Math.max(0, Math.abs(ly - bank.edge[i] + height / 2) - height / 2) / BRUSH;
        const d = ddx * ddx + ddy * ddy;
        if (d >= 1) continue;
        const take = height * (1 - d) * 0.72;
        bank.cols[i] = height - take;
        removed += take;
      }
      if (removed < 0.8) return;
      this.groundDirty = true;

      // ثلث المجروف يتكوّم أمام المؤشّر كما أمام المجرفة، والباقي يتطاير
      const dir = Math.sign(vx * bank.cos);
      if (dir && Math.abs(vx) > 40) {
        const ahead = Math.round((lx + dir * (BRUSH + 6)) / bank.step);
        for (let k = -2; k <= 2; k++) {
          const i = ahead + k;
          if (i >= 0 && i < bank.cols.length && bank.target[i] > 2) {
            bank.cols[i] = Math.min(bank.cols[i] + (removed * 0.33) / 5, bank.target[i] * 1.7);
          }
        }
      }
      const count = Math.min(Math.ceil(removed / 5), 9, MAX_GRAINS - this.grains.length);
      for (let k = 0; k < count; k++) {
        const along = lx + (Math.random() - 0.5) * BRUSH * 1.3;
        const at = clamp(Math.round(along / bank.step), 0, bank.cols.length - 1);
        const up = bank.edge[at] - 2 - Math.random() * 9;
        this.grains.push({
          x: bank.ox + along * bank.cos - up * bank.sin,
          y: bank.oy + along * bank.sin + up * bank.cos,
          vx: vx * (0.1 + Math.random() * 0.22) + (Math.random() - 0.5) * 90,
          vy: clamp(vy * 0.14, -120, 60) - 30 - Math.random() * 120,
          size: 3 + Math.random() * 4.6,
          life: 2.4
        });
      }
    });
  }

  // ==================== الإطار ====================

  private readonly onVisibility = (): void => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  };

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = Math.max(0, now - this.last);
    this.last = now;
    const dt = Math.min(raw, 50) / 1000;
    this.time += dt;
    this.adapt(raw);

    const scroll = window.scrollY;
    const scrolled = scroll - this.lastScroll;

    let moved = false;
    this.all.forEach((bank) => {
      if (bank.visible && bank.w && this.place(bank)) moved = true;
    });
    this.lastScroll = scroll;
    this.anchorGround();

    this.sinceBankDraw += raw;
    if (moved || this.groundDirty || this.sinceBankDraw >= BANK_FRAME_MS) {
      const elapsed = Math.min(this.sinceBankDraw, 100) / 1000;
      this.sinceBankDraw = 0;
      this.groundDirty = false;
      this.all.forEach((bank) => {
        if (!bank.visible || !bank.w) return;
        this.grow(bank, elapsed);
        this.settle(bank);
      });
      this.drawGround();
    }
    this.drawSky(dt, scrolled);
  };

  /** جهازٌ لا يلحق الإطارات: ندفٌ أقلّ بدل صفحةٍ ثقيلة */
  private adapt(raw: number): void {
    if (raw > 250) return;
    this.slowFrames = clamp(this.slowFrames + (raw > 26 ? 1 : -0.5), 0, 60);
    if (this.slowFrames < 60 || this.density <= 0.25) return;
    this.slowFrames = 0;
    this.density *= 0.6;
    this.populate();
  }

  private grow(bank: Bank, dt: number): void {
    const k = 1 - Math.exp((-dt * 2.4) / GROW_TIME);
    for (let i = 0; i < bank.cols.length; i++) bank.cols[i] += (bank.target[i] - bank.cols[i]) * k;
  }

  private settle(bank: Bank): void {
    const c = bank.cols;
    for (let i = 1; i < c.length; i++) {
      const diff = c[i] - c[i - 1];
      const lower = diff > 0 ? i - 1 : i;
      if (bank.cut?.[i] || Math.abs(diff) <= REPOSE || bank.target[lower] <= 0.5) continue;
      const slide = (Math.abs(diff) - REPOSE) * 0.25 * Math.sign(diff);
      c[i] -= slide;
      c[i - 1] += slide;
    }
  }

  /** هل بلغت النقطة سطح كومة؟ إن بلغت أضافت إليها واختفت */
  private land(x: number, y: number, step: number, amount: number): boolean {
    let landed = false;
    this.all.forEach((bank) => {
      if (landed || !bank.visible || !bank.w) return;
      const dx = x - bank.ox;
      const dy = y - bank.oy;
      const lx = dx * bank.cos + dy * bank.sin;
      if (lx < 0 || lx > bank.w) return;
      const ly = -dx * bank.sin + dy * bank.cos;
      const i = clamp(Math.round(lx / bank.step), 0, bank.cols.length - 1);
      const surface = bank.edge[i] - bank.cols[i];
      if (bank.target[i] < 1 || ly < surface || ly > surface + step + 3) return;
      for (let k = -3; k <= 3; k++) {
        const j = i + k;
        if (j < 0 || j >= bank.cols.length) continue;
        const cap = Math.max(bank.cols[j], bank.target[j] * 1.35);
        bank.cols[j] = Math.min(bank.cols[j] + amount * (1 - Math.abs(k) / 4), cap);
      }
      landed = true;
    });
    return landed;
  }

  // ==================== الرسم ====================

  private drawGround(): void {
    const ctx = this.groundCtx;
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, this.vw, this.groundH);
    const shift = this.lastScroll - this.groundTop;
    this.all.forEach((bank) => {
      if (!bank.visible || !bank.w) return;
      const y = bank.oy + shift;
      if (y < -80 || y > this.groundH + 80 || bank.ox > this.vw + 40 || bank.ox + bank.w < -40) return;
      const { cos, sin } = bank;
      ctx.setTransform(cos * d, sin * d, -sin * d, cos * d, bank.ox * d, y * d);
      this.drawBank(ctx, bank);
    });
  }

  /** مقاطع متّصلة: ما جُرف إلى الصفر فجوةٌ حقيقية لا خطٌّ أبيض رفيع */
  private drawBank(ctx: CanvasRenderingContext2D, bank: Bank): void {
    const { cols, edge, lip, cut, step, text } = bank;
    const n = cols.length;
    const foot = (k: number) => edge[k] + Math.min(lip[k], cols[k] * 0.42);
    let path = new Path2D();
    let any = false;
    let i = 0;
    while (i < n) {
      while (i < n && cols[i] < 0.6) i++;
      const a = i;
      while (i < n && cols[i] >= 0.6 && !(i > a && cut?.[i])) i++;
      const b = i - 1;
      if (b - a < 1) continue;
      any = true;
      path.moveTo(a * step, foot(a));
      let top = Infinity;
      let bottom = -Infinity;
      for (let k = a; k < b; k++) {
        const y0 = edge[k] - cols[k];
        const y1 = edge[k + 1] - cols[k + 1];
        path.quadraticCurveTo(k * step, y0, (k + 0.5) * step, (y0 + y1) / 2);
        top = Math.min(top, y0);
        bottom = Math.max(bottom, edge[k]);
      }
      path.quadraticCurveTo(b * step, edge[b] - cols[b], b * step, foot(b));
      for (let k = b; k > a; k--) {
        path.quadraticCurveTo(k * step, foot(k), (k - 0.5) * step, (foot(k) + foot(k - 1)) / 2);
      }
      path.closePath();
      if (text) {
        // قمم الحروف على ارتفاعاتٍ شتّى، فلكلٍّ تدرّجه
        this.paint(ctx, path, top, bottom + 1.5, true);
        path = new Path2D();
      }
    }
    if (any && !text) this.paint(ctx, path, -this.opts.maxDepth, 5, false);
  }

  /** ظلٌّ تحت الكومة ثمّ جسمها: أبيض في القمّة وأزرق بارد في القاع */
  private paint(ctx: CanvasRenderingContext2D, path: Path2D, top: number, bottom: number, text: boolean): void {
    ctx.save();
    ctx.translate(0, text ? 1.2 : 2);
    ctx.fillStyle = text ? 'rgba(40,74,116,0.42)' : 'rgba(62,96,138,0.2)';
    ctx.fill(path);
    ctx.restore();
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(text ? 0.4 : 0.62, '#f5f9ff');
    // أسماء المتاجر بيضاء غالباً: قاعٌ أعمق زرقةً يفصل الثلج عن الحرف
    g.addColorStop(1, text ? '#a3c3e6' : '#cbdcf0');
    ctx.fillStyle = g;
    ctx.fill(path);
    ctx.strokeStyle = 'rgba(126,158,198,0.5)';
    ctx.lineWidth = text ? 0.6 : 0.8;
    ctx.stroke(path);
  }

  private drawSky(dt: number, scrolled: number): void {
    const ctx = this.skyCtx;
    ctx.clearRect(0, 0, this.vw, this.vh);
    const t = this.time;
    const wind = Math.sin(t * 0.17) * 16 + Math.sin(t * 0.43 + 1.3) * 9;
    const p = this.pointer && performance.now() - this.pointer.at < 120 ? this.pointer : null;
    const damp = Math.exp(-dt * 1.8);
    // قفزةٌ إلى قسمٍ بعيد ليست تمريراً: إزاحة الندف بها تجمعها شريطاً واحداً
    const drift = Math.abs(scrolled) > this.vh * 0.5 ? 0 : scrolled;
    const span = this.vh + 62;

    for (const f of this.flakes) {
      if (p) {
        // نسمةٌ من حركة المؤشّر تحمل ما حوله
        const dx = f.x - p.x;
        const dy = f.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 14400) f.vx += p.vx * 0.06 * (1 - d2 / 14400) * (0.3 + f.depth);
      }
      f.vx = clamp(f.vx * damp, -260, 260);
      const step = f.fall * dt;
      f.x += (wind * (0.35 + f.depth) + Math.sin(t * 0.9 + f.phase) * 9 + f.vx) * dt;
      f.y += step - drift * (0.2 + f.depth * 0.6);

      if (f.x < -12) f.x += this.vw + 24;
      else if (f.x > this.vw + 12) f.x -= this.vw + 24;
      if (f.y > this.vh + 12) {
        f.y -= span;
        f.x = Math.random() * this.vw;
      } else if (f.y < -50) {
        f.y += span;
      }
      // المتوسّطة وحدها تستقرّ: البعيدة خلف البطاقات والقريبة أمامها
      if (!scrolled && f.depth > 0.08 && f.depth < 0.62 && this.land(f.x, f.y, step, 0.5 + f.size * 0.16)) {
        f.y = -12 - Math.random() * 30;
        f.x = Math.random() * this.vw;
        continue;
      }
      const near = f.depth > 0.75;
      const s = near ? f.size * 1.7 : f.size;
      ctx.globalAlpha = near ? 0.55 : 0.5 + f.depth * 0.55;
      ctx.drawImage(near ? this.soft : this.crisp, f.x - s / 2, f.y - s / 2, s, s);
    }

    let keep = 0;
    for (const g of this.grains) {
      g.vy += 620 * dt;
      g.vx *= 1 - 1.5 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt - scrolled;
      g.life -= dt;
      if (g.life <= 0 || g.y > this.vh + 20) continue;
      // ما تطاير قد يسقط على بطاقةٍ أدنى فيزيد كومتها
      if (g.vy > 60 && g.life < 2.1 && this.land(g.x, g.y, g.vy * dt, g.size * 0.14)) {
        this.groundDirty = true;
        continue;
      }
      this.grains[keep++] = g;
      ctx.globalAlpha = Math.min(1, g.life * 1.6);
      ctx.drawImage(this.crisp, g.x - g.size / 2, g.y - g.size / 2, g.size, g.size);
    }
    this.grains.length = keep;
    ctx.globalAlpha = 1;
  }
}
