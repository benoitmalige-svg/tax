// Introduction-reader offer ($19 for 48 hours, normally $29).
// 1. Right after someone signs up for the free introduction, the "Check your inbox"
//    card shows the offer.
// 2. The /reader page (link in the 48-hour email) shows the same offer.
// The 48-hour deadline is enforced server-side in /api/create-checkout-session-book.
(function () {
  var KEY = 'it_intro_signup';
  var WINDOW = 48 * 60 * 60 * 1000;

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; }
  }
  function save(email) {
    try {
      var prev = load();
      var t = prev && prev.email === email ? prev.t : Date.now();
      localStorage.setItem(KEY, JSON.stringify({ email: email, t: t }));
    } catch (_) {}
  }
  function fmtDeadline(ms) {
    try {
      return new Date(ms).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' });
    } catch (_) { return ''; }
  }
  function track(name) {
    try { if (window.va) window.va('event', { name: name }); } catch (_) {}
  }

  var css = '' +
    '.io-box{text-align:left;margin:22px auto 0;padding:22px 20px 20px;border-top:1px solid #e7dfcf;max-width:440px;}' +
    '.io-kicker{font-family:"Courier Prime",monospace;font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;color:#c96f4c;margin:0 0 8px;}' +
    '.io-h{font-family:"Archivo","Poppins",sans-serif;font-weight:800;color:#3d2a44;font-size:clamp(21px,5.2vw,25px);line-height:1.15;margin:0 0 10px;}' +
    '.io-p{font-family:"Courier Prime",monospace;font-size:15px;line-height:1.55;color:#4a4038;margin:0 0 14px;}' +
    '.io-price{font-family:"Archivo","Poppins",sans-serif;font-weight:800;color:#3d2a44;font-size:30px;margin:4px 0 2px;}' +
    '.io-price s{color:#9a8d80;font-weight:600;font-size:20px;margin-left:8px;}' +
    '.io-ends{font-family:"Courier Prime",monospace;font-size:13px;color:#7a6c60;margin:0 0 14px;}' +
    '.io-list{list-style:none;padding:0;margin:0 0 16px;font-family:"Poppins",sans-serif;font-size:14.5px;line-height:1.5;color:#2a2320;}' +
    '.io-list li{padding-left:22px;position:relative;margin:0 0 7px;}' +
    '.io-list li:before{content:"\\2713";position:absolute;left:0;color:#c96f4c;font-weight:700;}' +
    '.io-guar{font-family:"Poppins",sans-serif;font-size:13.5px;line-height:1.5;color:#3d2a44;background:#f4ecdb;border-radius:12px;padding:12px 14px;margin:0 0 16px;}' +
    '.io-email{width:100%;box-sizing:border-box;font-size:16px;padding:13px 14px;border:1px solid #d8cfbf;border-radius:12px;margin:0 0 10px;font-family:"Poppins",sans-serif;}' +
    '.io-btn{display:block;width:100%;border:0;cursor:pointer;background:#c96f4c;color:#fff;font-family:"Archivo","Poppins",sans-serif;font-weight:800;font-size:17px;padding:16px 18px;border-radius:999px;box-shadow:0 12px 28px rgba(201,111,76,.35);}' +
    '.io-btn[disabled]{opacity:.7;cursor:default;}' +
    '.io-err{font-family:"Poppins",sans-serif;font-size:14px;color:#b0432a;margin:10px 0 0;display:none;}' +
    '.io-skip{display:block;text-align:center;margin:14px 0 0;font-family:"Courier Prime",monospace;font-size:13.5px;color:#7a6c60;}';
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function offerHTML(opts) {
    var ends = opts.deadline ? 'Reader price ends ' + fmtDeadline(opts.deadline) + '.' : 'Reader price available for 48 hours after you sign up.';
    return '' +
      '<div class="io-box">' +
        '<p class="io-kicker">' + (opts.kicker || 'While you wait') + '</p>' +
        '<h3 class="io-h">' + (opts.title || 'Don’t stop at the introduction.') + '</h3>' +
        '<p class="io-p">The introduction ends right where the book begins. Get the complete <em>Identity Tax</em> now and keep reading straight through.</p>' +
        '<p class="io-price">$19<s>$29</s></p>' +
        '<p class="io-ends">Introduction-reader price. ' + ends + '</p>' +
        '<ul class="io-list">' +
          '<li>The complete book, all three acts, PDF and EPUB, in your inbox right away</li>' +
          '<li>A private invitation to read <em>Purpose</em>, a 33-page essay normally shared only with members of Les Essais</li>' +
          '<li>The Double Entry Protocol, the practice the book builds toward in Act Three</li>' +
        '</ul>' +
        '<p class="io-guar"><strong>Read Act One.</strong> If it doesn’t land, reply to any of my emails and I’ll refund you in full. Keep the book.</p>' +
        (opts.askEmail ? '<input class="io-email" type="email" placeholder="The email you used for the introduction" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value="' + (opts.email || '').replace(/"/g, '&quot;') + '">' : '') +
        '<button class="io-btn" type="button">Get the book for $19 →</button>' +
        '<p class="io-err" role="alert"></p>' +
        '<a class="io-skip" href="#" data-io-skip>No thanks, I’ll start with the introduction.</a>' +
      '</div>';
  }

  function wire(root, getEmail, onSkip) {
    var btn = root.querySelector('.io-btn');
    var err = root.querySelector('.io-err');
    var skip = root.querySelector('[data-io-skip]');
    if (skip) skip.addEventListener('click', function (e) { e.preventDefault(); track('intro_offer_skip'); onSkip(); });
    btn.addEventListener('click', function () {
      var email = (getEmail() || '').trim();
      err.style.display = 'none';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        err.textContent = 'Please enter the email you used for the introduction.'; err.style.display = 'block'; return;
      }
      var label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Loading…';
      track('intro_offer_click');
      fetch('/api/create-checkout-session-book', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offer: 'intro', email: email })
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (res.d && res.d.url) { window.location.assign(res.d.url); return; }
        if (res.d && res.d.expired) {
          err.innerHTML = 'The $19 reader price has ended for this email (it lasts 48 hours after signing up). The book is still available for $29 <a href="/#offer">here</a>.';
          err.style.display = 'block';
        } else {
          err.textContent = (res.d && res.d.error) || 'Checkout is temporarily unavailable. Please try again.';
          err.style.display = 'block';
        }
        btn.disabled = false; btn.textContent = label;
      }).catch(function () {
        err.textContent = 'Checkout is temporarily unavailable. Please try again.'; err.style.display = 'block';
        btn.disabled = false; btn.textContent = label;
      });
    });
  }

  // 1. Remember the email when someone signs up, then show the offer in the done card.
  document.querySelectorAll('.ic-card').forEach(function (card) {
    var form = card.querySelector('.ic-form');
    var input = form && form.querySelector('input[type=email]');
    var lastEmail = '';
    if (form) form.addEventListener('submit', function () { lastEmail = (input.value || '').trim(); }, true);
    var shown = false;
    new MutationObserver(function () {
      if (shown || !card.classList.contains('is-done') || !lastEmail) return;
      shown = true;
      save(lastEmail);
      var s = load();
      var done = card.querySelector('.ic-done');
      if (!done) return;
      var wrap = document.createElement('div');
      wrap.innerHTML = offerHTML({ deadline: s ? s.t + WINDOW : null });
      done.appendChild(wrap);
      track('intro_offer_view');
      wire(wrap, function () { return lastEmail; }, function () { wrap.remove(); });
    }).observe(card, { attributes: true, attributeFilter: ['class'] });
  });

  // 2. The dedicated /reader page (linked from the 48-hour email) shows the offer
  //    with an email field.
  var mountPoint = document.getElementById('reader-offer');
  if (mountPoint) {
    var s = load();
    var fresh = s && Date.now() - s.t <= WINDOW;
    mountPoint.innerHTML = offerHTML({ kicker: 'Your introduction-reader price', title: 'Keep reading The Identity Tax.', askEmail: true, email: s ? s.email : '', deadline: fresh ? s.t + WINDOW : null });
    track('intro_offer_view_link');
    wire(mountPoint, function () { var i = mountPoint.querySelector('.io-email'); return i ? i.value : ''; }, function () { window.open('/', '_self'); });
  }
})();
