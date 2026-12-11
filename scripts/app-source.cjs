// Legacy fixture suites locate individual render functions in the unminified source.
const fs = require('node:fs');
const path = require('node:path');
const source = name => fs.readFileSync(path.join(__dirname,'../src',name),'utf8').replace(/\r\n/g,'\n');
module.exports = () => {
  const runtime = source('runtime.js').replace(/\/\* shared: ([\w-]+) \*\//g, (_,name)=>source(name+'.js'));
  return source('shell.html').replace('<!-- application -->', () =>
    '<script>\n'+[runtime,source('features/academy.js'),source('app.js'),source('mount.js')].join('\n')+'\n</script>');
};
