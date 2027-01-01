export function manualPostageEnabled(tenant:string){
 return tenant==='guild'&&process.env.GUILD_MANUAL_JOURNEY==='approved';
}
