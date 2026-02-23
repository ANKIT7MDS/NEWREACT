# Tools

## Cache-bust version bump

जब भी तुम GitHub Pages पर नया deploy/push करो और browser cache की वजह से पुराना JS/CSS लोड हो रहा हो, तब `?v=` version bump कर दो।

### Run

```bash
node tools/bump-version.js 20260222_3
```

या बिना argument के auto timestamp version बन जाएगा:

```bash
node tools/bump-version.js
```

यह script repo में सभी `.html`, `.js`, `.css` files में `?v=...` को replace करता है।
Runtime logic में कोई बदलाव नहीं करता — सिर्फ query param update करता है।


## Extra Tools (No runtime impact)

### 1) Site check
```bash
node tools/check-site.js
```

### 2) Find identical duplicates
```bash
node tools/find-duplicates.js
```

### 3) Version bump (cache bust)
```bash
node tools/bump-version.js
```

### 4) Similarity report (near-duplicate candidates)
```bash
node tools/similarity-report.js
```
