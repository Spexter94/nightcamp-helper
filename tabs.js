(function(){var b=document.body,t1=document.getElementById('tBoss'),t2=document.getElementById('tFarm');
function set(t){b.setAttribute('data-tab',t);t1.className=t==='boss'?'on':'';t2.className=t==='farm'?'on':'';try{localStorage.setItem('nchTab',t)}catch(e){}window.scrollTo(0,0)}
t1.onclick=function(){set('boss')};t2.onclick=function(){set('farm')};
try{var s=localStorage.getItem('nchTab');if(s==='farm')set('farm')}catch(e){}
var bm=document.getElementById('tMode');
if(bm&&window.chrome&&chrome.windows){chrome.windows.getCurrent(function(w){var pop=w&&w.type==='popup';bm.textContent=pop?'▤':'🗗';bm.title=pop?'สลับไปแสดงเป็นแถบด้านขวาของเบราว์เซอร์':'สลับไปแสดงเป็นหน้าต่างแยก';
bm.onclick=function(){if(pop){chrome.storage.local.set({mode:'side'},function(){chrome.windows.getLastFocused({windowTypes:['normal']},function(m){if(chrome.runtime.lastError||!m)return;chrome.sidePanel.open({windowId:m.id}).then(function(){window.close()}).catch(function(){})})})}
else{chrome.storage.local.set({mode:'window'},function(){chrome.runtime.sendMessage({type:'openWin'});setTimeout(function(){window.close()},300)})}}})}
})();
