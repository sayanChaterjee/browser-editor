// Two rows of chips that slide with the page's own scrolling (globals.css), so nothing moves by itself
const ROWS = [
  {
    dot: "bg-brand",
    slide: "slide-left",
    chips: [
      "Flexbox",
      "CSS Grid",
      "Semantic HTML",
      "Transitions",
      "Media queries",
      "Forms",
      "Custom properties",
      "Events",
      "The DOM",
      "Positioning",
      "Hover states",
      "Typography",
      "Animations",
      "Selectors",
    ],
  },
  {
    dot: "bg-warning",
    slide: "slide-right",
    chips: [
      "Landing page",
      "Pricing table",
      "Login form",
      "Profile card",
      "Navigation bar",
      "Photo gallery",
      "Product page",
      "Dashboard",
      "Quiz",
      "Countdown",
      "To-do list",
      "Newsletter",
      "Portfolio",
      "Checkout",
    ],
  },
];

export default function Topics() {
  return (
    <section aria-label="What you can practise" className="pb-8 pt-12">
      <p className="px-5 text-center text-[15px] text-muted-foreground">
        From your first <b className="text-foreground">flexbox</b> to a whole <b className="text-foreground">landing page</b> against the
        clock
      </p>
      <div
        aria-hidden
        className="mt-7 space-y-3 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
      >
        {ROWS.map(({ dot, slide, chips }) => (
          <div key={slide} className={`flex w-max gap-3 ${slide}`}>
            {[...chips, ...chips].map((chip, i) => (
              <span
                key={i}
                className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm text-muted-foreground"
              >
                <span className={`size-1.5 rounded-full ${dot}`} /> {chip}
              </span>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
