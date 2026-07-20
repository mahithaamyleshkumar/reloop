let productsCache = [];
let compareIds = JSON.parse(localStorage.getItem('reloopCompare') || '[]');

async function loadCategories() {
  const { categories } = await API.get('/api/categories');
  category.innerHTML += categories.map(c => `<option value="${c.id}">${c.icon || ''} ${escapeHtml(c.name)}</option>`).join('');
}
async function loadProducts() {
  productGrid.innerHTML = '<div class="empty" style="grid-column:1/-1"><span class="loading"></span></div>';
  const q = new URLSearchParams();
  for (const id of ['search','category','condition','listingType','minPrice','maxPrice','city','sort']) { const v=document.getElementById(id).value.trim(); if(v) q.set(id,v); }
  if (campusOnly.checked) q.set('campusOnly','true');
  try {
    const { products } = await API.get(`/api/products?${q}`); productsCache = products; renderProducts(products);
  } catch (e) { productGrid.innerHTML=`<div class="empty" style="grid-column:1/-1">${escapeHtml(e.message)}</div>`; }
}
function renderProducts(products) {
  resultCount.textContent = `${products.length} product${products.length===1?'':'s'} found`;
  if (!products.length) { productGrid.innerHTML='<div class="empty" style="grid-column:1/-1">No products match these filters.</div>'; return; }
  productGrid.innerHTML = products.map(p=>`<article class="card product-card card-hover">
    <button class="wishlist-btn" data-wishlist="${p.id}" title="Wishlist">${Number(p.is_wishlisted)?'♥':'♡'}</button>
    <a href="/product.html?id=${p.id}">${p.image_url?`<img class="product-card-image" src="${p.image_url}" alt="${escapeHtml(p.name)}">`:`<div class="product-placeholder">${p.category_icon||'📦'}</div>`}</a>
    <div class="product-card-body"><div class="product-card-title">${escapeHtml(p.name)}</div><div class="product-meta"><span>${conditionLabel(p.product_condition)}</span><span>•</span><span>${escapeHtml(p.city)}</span><span>•</span><span>Trust ${p.trust_score}</span></div><div class="product-card-footer"><div class="price">${formatCurrency(p.asking_price)}</div><label class="checkbox-row"><input type="checkbox" data-compare="${p.id}" ${compareIds.includes(Number(p.id))?'checked':''}> Compare</label></div></div></article>`).join('');
  bindProductActions(); renderCompareBox();
}
function bindProductActions(){
  document.querySelectorAll('[data-wishlist]').forEach(btn=>btn.onclick=async()=>{try{const d=await API.post(`/api/products/${btn.dataset.wishlist}/wishlist`,{});btn.textContent=d.wishlisted?'♥':'♡';toast(d.message,'success')}catch(e){if(e.status===401)location.href='/login.html';else toast(e.message,'error')}});
  document.querySelectorAll('[data-compare]').forEach(box=>box.onchange=()=>{const id=Number(box.dataset.compare);if(box.checked){if(compareIds.length>=3){box.checked=false;return toast('You can compare up to three products.','error')}compareIds.push(id)}else compareIds=compareIds.filter(x=>x!==id);localStorage.setItem('reloopCompare',JSON.stringify(compareIds));renderCompareBox()});
}
function renderCompareBox(){const selected=productsCache.filter(p=>compareIds.includes(Number(p.id)));compareBox.classList.toggle('active',compareIds.length>0);compareItems.innerHTML=selected.map(p=>`<span class="compare-chip">${escapeHtml(p.name)}</span>`).join('')||`${compareIds.length} selected`;}
async function showComparison(){try{const items=await Promise.all(compareIds.map(id=>API.get(`/api/products/${id}`).then(d=>d.product)));comparisonContent.innerHTML=`<div class="table-wrap"><table><thead><tr><th>Feature</th>${items.map(p=>`<th>${escapeHtml(p.name)}</th>`).join('')}</tr></thead><tbody>${[['Price',p=>formatCurrency(p.asking_price)],['Condition',p=>conditionLabel(p.product_condition)],['Category',p=>p.category_name],['Location',p=>p.city],['Listing type',p=>p.listing_type],['Seller trust',p=>`${p.trust_score}/100`],['Views',p=>p.view_count]].map(([label,fn])=>`<tr><td><strong>${label}</strong></td>${items.map(p=>`<td>${escapeHtml(String(fn(p)))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;compareModal.classList.add('active')}catch(e){toast(e.message,'error')}}
applyFilters.onclick=loadProducts; clearFilters.onclick=()=>{document.querySelectorAll('.filters input,.filters select').forEach(el=>{if(el.type==='checkbox')el.checked=false;else el.value=''});sort.value='newest';loadProducts()};compareNow.onclick=showComparison;document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('.modal').classList.remove('active'));
document.addEventListener('DOMContentLoaded',async()=>{await loadCategories();await loadProducts()});
