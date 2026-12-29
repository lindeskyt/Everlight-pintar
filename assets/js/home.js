/* Home page: countdown + scroll reveal */
(() => {
  const target = new Date("2027-01-05T09:00:00+07:00").getTime();
  const ids = ["days", "hours", "minutes", "seconds"];
  const nodes = ids.map((id) => document.getElementById(id));
  const countdown = document.getElementById("countdown");
  const endedMessage = document.getElementById("endedMessage");
  const deadline = document.getElementById("deadline");
  const previous = ["", "", "", ""];
  let finished = false;
  let timer = null;

  function updateCountdown() {
    const remaining = target - Date.now();
    if (remaining <= 0) {
      if (finished) return;
      finished = true;
      if (countdown) countdown.hidden = true;
      if (deadline) deadline.hidden = true;
      if (endedMessage) endedMessage.hidden = false;
      if (timer) window.clearInterval(timer);
      return;
    }
    const values = [
      Math.floor(remaining / 86400000),
      Math.floor((remaining % 86400000) / 3600000),
      Math.floor((remaining % 3600000) / 60000),
      Math.floor((remaining % 60000) / 1000)
    ];
    values.forEach((value, index) => {
      const formatted = String(value).padStart(2, "0");
      if (formatted !== previous[index] && nodes[index]) {
        previous[index] = formatted;
        nodes[index].textContent = formatted;
      }
    });
  }

  updateCountdown();
  if (!finished) timer = window.setInterval(updateCountdown, 1000);

  const revealItems = document.querySelectorAll(".reveal");
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !reduceMotion) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("visible"));
  }
})();
