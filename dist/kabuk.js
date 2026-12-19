/* Vireo çerçevesi: sol menüyü daralt / genişlet (tercih saklanır) */
(function(){
const A=window.A,b=document.getElementById('raydar');if(!b)return;
const uygula=v=>{document.body.classList.toggle('ray-dar',v);b.querySelector('span').textContent=v?'Genişlet':'Daralt';setTimeout(()=>A&&A.map&&A.map.invalidateSize(),220)};
let dar=false;try{dar=localStorage.getItem('xre_ray_dar')==='1'}catch(e){}uygula(dar);
b.addEventListener('click',e=>{e.stopPropagation();dar=!dar;try{localStorage.setItem('xre_ray_dar',dar?'1':'0')}catch(x){}uygula(dar)});
})();
