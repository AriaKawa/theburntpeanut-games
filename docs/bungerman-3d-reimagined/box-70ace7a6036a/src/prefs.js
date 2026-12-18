const name='bungerman.reimagined.v1'
export function preferences(){
 const data={fighter:0,map:0,camera:0,best:0,music:true,sfx:true,musicVol:.63,fxVol:.78,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,shake:true}
 try{
  const saved=JSON.parse(localStorage.getItem(name))
  if(saved)for(const [k,v] of Object.entries(data))if(typeof saved[k]===typeof v)data[k]=saved[k]
 }catch{}
 for(const [k,n] of [['fighter',4],['map',3],['camera',3]])if(!Number.isInteger(data[k])||data[k]<0||data[k]>=n)data[k]=0
 return data
}
export function save(pref){try{localStorage.setItem(name,JSON.stringify(pref))}catch{}}
