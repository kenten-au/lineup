// Reference photos and their credits. Missing files fall back to a drawn guide.
let cache;
export async function refs() { return cache ||= fetch('assets/ref/refs.json').then(r => r.ok ? r.json() : {}).catch(() => ({})); }
