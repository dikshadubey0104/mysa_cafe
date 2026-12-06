self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Mysa Café · Order alert',{
  body:'Tap to check the staff order queue.',
  icon:'/staff-icon-192.png'
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
  const staff=windows.find(window=>new URL(window.url).pathname==='/staff');
  return staff?staff.focus():clients.openWindow('/staff');
 })());
});
