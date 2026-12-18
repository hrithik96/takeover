'use strict';
const {createHash}=require('node:crypto');
// Use the exact inline script text the HTML parser sees. Tests that instrument
// a private copy also need to update that copy's digest.
module.exports=html=>{
  const script=html.split('<script>')[1]?.split('</script>')[0];
  if(!script||html.split('<script>').length!==2)throw Error('Expected one inline script');
  const digest=createHash('sha256').update(script.replace(/\r\n?/g,'\n')).digest('base64');
  if(!html.includes("script-src '"))throw Error('Missing script directive');
  return html.replace(/script-src '[^']+'/, "script-src 'sha256-"+digest+"'");
};
