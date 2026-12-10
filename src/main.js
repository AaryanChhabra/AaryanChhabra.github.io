// Main page entry. Step 1 only keeps the footer year current;
// the 3D hero, scroll animation and styles arrive in later steps.
const year = document.getElementById('year');
if (year) year.textContent = String(new Date().getFullYear());
