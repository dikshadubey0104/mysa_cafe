self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Your Mysa order is ready',{body:'Open Mysa to see your order update.',icon:'/logo.jpg',tag:'mysa-ready'}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
  const order=windows.find(w=>new URL(w.url).searchParams.has('ticket'));
  return order?order.focus():clients.openWindow('/#tracker');
 })());
});
