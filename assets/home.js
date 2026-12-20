'use strict';
const one = selector => document.querySelector(selector);
const menu = one('.menu');
const nav = one('#navigation');
menu.hidden = false;
function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});

const homes = [...document.querySelectorAll('.home')];
const gallery = one('#scenes');
const labels = [one('#scene-name').textContent];
for (const home of homes) {
  const photo = home.querySelector('img').cloneNode();
  labels.push(photo.alt);
  gallery.append(photo);
}
let index = 0;
function changeScene(step) {
  gallery.children[index].classList.remove('current');
  index = (index + step + labels.length) % labels.length;
  gallery.children[index].classList.add('current');
  one('#count').textContent = String(index + 1).padStart(2, '0');
  one('.rule').style.setProperty('--progress', (index + 1) / labels.length);
  one('#scene-name').textContent = labels[index];
}
one('.prev').onclick = () => changeScene(-1);
one('.next').onclick = () => changeScene(1);
one('.controls').hidden = false;

const filters = one('#filters');
const button = one('#filters-button');
button.hidden = false;
button.onclick = () => {
  filters.hidden = !filters.hidden;
  button.setAttribute('aria-expanded', String(!filters.hidden));
};
function applyFilters() {
  const {area, beds, price} = Object.fromEntries(new FormData(filters));
  for (const home of homes) {
    const data = home.dataset;
    const tier = data.price < 2000 ? '0' : data.price <= 2500 ? '1' : '2';
    home.hidden = Boolean((area && data.area !== area) || (beds && data.beds !== beds) || (price && tier !== price));
  }
  one('#empty').hidden = homes.some(home => !home.hidden);
  button.classList.toggle('selected', Boolean(area || beds || price));
}
filters.onchange = applyFilters;
// The reset event fires before the browser restores the select elements.
filters.onreset = () => requestAnimationFrame(applyFilters);
window.addEventListener('pageshow', applyFilters);
const detail = one('#detail');
one('.close').onclick = () => detail.close();
detail.addEventListener('click', event => {
  const box = detail.getBoundingClientRect();
  if (event.target === detail && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) detail.close();
});
homes.forEach(home => {
  const link = home.querySelector('.details');
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || !detail.showModal) return;
    event.preventDefault();
    const img = home.querySelector('img');
    one('.detail-image').src = img.src;
    one('.detail-image').alt = img.alt;
    one('#detail .kicker').textContent = home.dataset.area + ' · Coming soon';
    one('#detail-title').textContent = home.querySelector('h3').textContent;
    one('#detail .spec').textContent = home.querySelector('.spec').textContent + ' · ' + home.querySelector('.price span').textContent;
    one('#detail .description').textContent = home.querySelector('.description').textContent;
    one('#detail a').href = link.href;
    detail.showModal();
  });
});
