const categories={'Coffee':['Hot coffee','Cold coffee','Mysa signatures'],'Tea & coolers':['Tea & iced tea','Mocktails & coolers','Milkshakes'],'Starters & Bites':['Veg Starters','Non-Veg Starters'],'Café kitchen':['Toast & quick bites','The Egg Nest','Fries','Sandwiches','Burgers'],'Pizza':['Pizza'],'Pasta & more':['Pasta','Noodles','Dumplings','Salads']};
const banners={
 'Hot coffee':['☕','A warm cup with a view.'],'Cold coffee':['🧊','Ice, coffee and a little time to yourself.'],'Mysa signatures':['✨','House brews worth a second sip.'],
 'Burgers':['🍔','Burgers worth putting the game on pause for.'],'Pasta':['🍝','A forkful of comfort.'],'Pizza':['🍕','House dough, house sauce and basil from our garden.'],
 'Dumplings':['🥟','A plate to pass around.'],'Sandwiches':['🥪','Toasty bites for a long catch-up.'],'Noodles':['🍜','Something warm to twirl over a chat.'],
 'Tea & iced tea':['🍵','A tea break, hot or iced.'],'Milkshakes':['🥤','Thick shakes for a sweet break.']
};
const photoIndex = new Map(Object.values(menu).flat().map((row, index) => [row, index]));
const photoPath = row => 'food/' + photoIndex.get(row) + '.webp';
let size=0;
const sizes=['8″ thick crust','10″ thick crust','9″ thin crust','11″ thin crust'];
const results=document.querySelector('#results'),search=document.querySelector('#search');
const tabs=document.querySelector('#tabs');
const categoryId=name=>'category-'+Object.keys(categories).indexOf(name);
function highlight(name){
 for(const btn of tabs.children){
  const active=btn.textContent===name;
  btn.classList.toggle('active',active);
  btn.setAttribute('aria-pressed',String(active));
  if(active && tabs.scrollWidth>tabs.clientWidth){
   tabs.scrollLeft=btn.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-btn.offsetWidth)/2;
  }
 }
}
function followScroll(){
 if(search.value.trim()){highlight('');return}
 const sections=[...results.querySelectorAll('[data-category]')];
 const offset=document.querySelector('.tools').offsetHeight+24;
 const current=sections.filter(el=>el.getBoundingClientRect().top<=offset).pop()||sections[0];
 if(current)highlight(current.dataset.category);
}
new ResizeObserver(([entry])=>document.documentElement.style.setProperty('--menu-bar-height',Math.ceil(entry.target.offsetHeight)+'px')).observe(document.querySelector('.tools'));
let pending=false;
addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;followScroll()})}},{passive:true});
for(const name of Object.keys(categories)){
 const btn=document.createElement('button');
 btn.textContent=name;
 btn.onclick=()=>{
  if(search.value){search.value='';render()}
  document.getElementById(categoryId(name)).scrollIntoView({block:'start'});
  highlight(name);
 };
 tabs.append(btn);
}
function render(){
 const q=search.value.trim().toLowerCase();let html='';
 for(const [cat,groups] of Object.entries(categories)){
 let groupHtml='';
for(const group of groups){const pizza=group==='Pizza';const rows=menu[group].filter(r=>[cat,group,...r].join(' ').toLowerCase().includes(q));if(!rows.length)continue;
let last='';const items=rows.map(r=>{if(pizza){const head=last===r[0]?'':'<h4>'+r[0]+'</h4>';last=r[0];return head+item(r[1],r[size+2],r,group)}
let label=r[0];if(group==='Toast & quick bites'&&r[1].includes('/'))label+=' <small>(Half / Full)</small>';return item(label,r[1],r,group)}).join('');
const labels=group==='Sandwiches'?'Single / Full':['Pasta','Noodles'].includes(group)?'Veg / Chicken':'';
groupHtml+='<section class="group '+(pizza?'wide':'')+'"><div class="group-heading"><img loading="lazy" src="'+photoPath(menu[group][0])+'" alt=""><div><h3>'+(banners[group]?.[0]||'')+' '+group+'</h3>'+(banners[group]?'<p>'+banners[group][1]+'</p>':'')+'</div></div>'+(pizza?'<p><label>Size & crust &nbsp;<select id="size">'+sizes.map((s,i)=>'<option value="'+i+'" '+(size===i?'selected':'')+'>'+s+'</option>').join('')+'</select></label></p>':'')+(labels?'<p class="hint">'+labels+'</p>':'')+'<div class="cards">'+items+'</div></section>'}
if(groupHtml)html+='<div class="category-block" id="'+categoryId(cat)+'" data-category="'+cat+'">'+groupHtml+'</div>';}
results.innerHTML=html||'<p>No matching items. Try coffee, paneer, or fries.</p>';followScroll();const sel=document.querySelector('#size');if(sel)sel.onchange=()=>{size=Number(sel.value);render();document.querySelector('#size').focus()}}
function item(name,prices,row,group){
 return '<article class="item"><img loading="lazy" src="'+photoPath(row)+'" alt=""><div class="dish"><span>'+name+'</span><span class="price">'+prices.split(' / ').map(p=>'₹'+p).join(' / ')+'</span>'+orderControl(row,group)+'</div></article>'
}
search.oninput=render;
const stories=[['journal-first','The first Mysa','At the first Mysa, you could pick a book from the shelf, leave a doodle on the wall, or settle in with a coffee. Those small details were part of the café Chef Geetesh built in Dehradun.','“My Happy Place” is the line we chose for Mysa. As we move to a new home, we’re taking that idea with us.'],['journal-table','A little more time at the table','Some café visits start with butter toast and tea. Others stretch into another round of fries while everyone decides what to share. Both have a place on the Mysa menu.','If you’re choosing between a little and a lot, the avocado toast and peanut butter & banana toast each come in Half and Full portions.'],['pizza','Find your pizza','Chef Geetesh makes our pizzas himself. It starts with Mysa’s own dough and pizza sauce, and the basil comes from our garden.','For a first taste, try the Margherita. Like a thicker bite? Choose the 8- or 10-inch thick crust. For a thin base to share, pick the 9- or 11-inch.']];
stories.splice(1,0,
 ['journal-upstairs','Upstairs at Mysa','Take your drinks up to the top floor for the view. It’s a lovely spot for a slow date or a catch-up with friends over a pizza.','Bring Ludo to the table for a noisy rematch, set up a quieter game of chess, or find out who has the steadiest hand at Jenga.'],
 ['ps','At the PlayStation corner','Pick a friendly challenge before you start. Play one round, swap the controller, and give the next person at the table a turn.','A café house rule to try: the winner picks the next challenge, and the runner-up picks the music for the walk home.'],
 ['books','One shelf, two cups','Open a book from the café shelf and read the first page over coffee. If a sentence catches you, share it with the person across the table.','Try a two-person book swap: each of you picks a book for the other, then explains the choice in one sentence.'],
 ['journal-sketch','The three-second sketch','Grab paper and a pen. One person calls out an object and everyone else gets three seconds to sketch it. Try a key, a cloud, a bicycle, a teapot and a kite.','After ten objects, turn the drawings over. How many can you remember? Switch callers and play again.']
);
document.querySelector('#stories').innerHTML=stories.map(([pic,title,a,b])=>'<details><summary><img src="'+pic+'.webp" alt="">'+title+'</summary><p>'+a+'</p><p>'+b+'</p></details>').join('');
