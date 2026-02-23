# EventLens — GitHub Pages

## सीधे upload करो — बस काम करेगा!

इस folder की सभी files GitHub repo में upload करो।

## Files

| File | क्या है |
|------|---------|
| index.html | Face Search Gallery |
| index_landing.html | Landing Page |
| client-gallery.html | Client Gallery |
| staff-upload.html | Staff Upload |
| awseventlens-single-v3.html | Admin Dashboard |
| political_visitor_form.html | Visitor Entry |
| political_party_attendance_form.html | Party Attendance |
| political_mandal_reporting_form.html | Mandal Reporting |
| political_coordinator_entry_form.html | Coordinator Entry |
| political_program_info_form.html | Program Info |
| political_president_tour_form.html | President Tour |
| political_president_tour_dashboard.html | Tour Dashboard |
| political-search.html | Political Search |
| political-admin-console.html | Political Admin |
| district_data.json | District Data |

---

## Cache / Versioning (GitHub Pages)

अगर कभी deploy के बाद भी पुराने JS/CSS की वजह से update नहीं दिख रहा हो, तो `tools/bump-version.js` चलाकर `?v=` version bump कर दो:

```bash
node tools/bump-version.js 20260222_3
```

(ये सिर्फ query params बदलता है, working logic नहीं।)

---

## React Scaffold (Safe)

`app/` folder में Vite + React scaffold add किया गया है।

- आपकी existing HTML pages (root में) **as-it-is** चलती रहेंगी — कोई logic change नहीं।
- React app एक safe shell है, जो legacy pages को iframe में open करके दिखाता है (gradual migration के लिए)।

### Local run (React dev)

```bash
npm install
npm run dev:app
```

### Build output (Legacy + React together)

ये command `dist/` बनाता है:
- legacy site ⇒ `dist/` root में (same URLs)
- React app ⇒ `dist/app/`

```bash
npm run build:dist
```

> GitHub Pages पर अगर आप `dist/` publish कराओ (Actions/gh-pages) तो पुराना site भी same चलेगा + नया React `/app/` पर मिलेगा।

### Publish React on current GitHub Pages (without changing settings)

अगर आप अभी वाली GitHub Pages settings (repo root publish) ही रखना चाहते हो, तो React app को static folder `react/` में generate करके commit कर सकते हो:

```bash
npm install
npm run publish:app
```

फिर site पर React app यहाँ मिलेगा:
- `/react/`
