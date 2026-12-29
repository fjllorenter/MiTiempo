// Se ejecuta antes de pintar para evitar el destello del tema contrario.
try { const t = JSON.parse(localStorage.getItem('mitiempo') || '{}').tema; if (t === 'claro' || t === 'oscuro') document.documentElement.dataset.tema = t; } catch { /* sin almacenamiento */ }
