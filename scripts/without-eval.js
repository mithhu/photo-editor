/**
 * Two libraries write JavaScript as text and run it, which our Content-Security-Policy
 * (vercel.json) forbids: allowing it would let injected text run as well. Their
 * generated functions are replaced by ordinary ones that do the same.
 *
 * Each replacement fails the build when the code it expects is gone, such as after
 * an update of the library.
 */

/** Swap everything from `start` up to `end` */
function replaceBetween(source, start, end, replacement) {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from)
  if (from < 0 || to < 0) throw new Error(`Could not find "${start}". The library has changed, see scripts/without-eval.js.`)
  return source.slice(0, from) + replacement + source.slice(to)
}

/** Glue between JavaScript and MediaPipe's engine. These are Emscripten's helpers, without the generated code. */
const NAMED_FUNCTION = `function createNamedFunction(name,body){
  name=makeLegalFunctionName(name);
  return {[name]:function(){"use strict";return body.apply(this,arguments)}}[name]
}`

const INVOKER = `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){
  var argCount=argTypes.length;
  if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!")}
  var isMethod=argTypes[1]!==null&&classType!==null;
  var needsStack=argTypes.slice(1).some(function(type){return type!==null&&type.destructorFunction===undefined});
  var returns=argTypes[0].name!=="void";
  return createNamedFunction(humanName,function(){
    if(arguments.length!==argCount-2){
      throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+(argCount-2)+" args!")
    }
    var destructors=needsStack?[]:null;
    var types=isMethod?argTypes.slice(1):argTypes.slice(2);
    var values=isMethod?[this].concat(Array.from(arguments)):Array.from(arguments);
    var wired=types.map(function(type,i){return type.toWireType(destructors,values[i])});
    var result=cppInvokerFunc.apply(null,[cppTargetFunc].concat(wired));
    if(needsStack){runDestructors(destructors)}
    else{types.forEach(function(type,i){if(type.destructorFunction!==null){type.destructorFunction(wired[i])}})}
    if(returns){return argTypes[0].fromWireType(result)}
  })
}`

const METHOD_CALLER = `function __emval_get_method_caller(argCount,argTypes){
  var types=__emval_lookupTypes(argCount,argTypes);
  var retType=types[0];
  var params=types.slice(1);
  return __emval_addMethodCaller(function(handle,name,destructors,args){
    var offset=0;
    var values=params.map(function(type){
      var value=type.readValueFromPointer(args+offset);
      offset+=type.argPackAdvance;
      return value
    });
    var result=handle[name].apply(handle,values);
    params.forEach(function(type,i){if(type.deleteObject){type.deleteObject(values[i])}});
    if(!retType.isVoid){return retType.toWireType(destructors,result)}
  })
}`

/** For face_mesh_solution_*_bin.js */
export function faceEngineWithoutEval(source) {
  let result = replaceBetween(source, 'function createNamedFunction(', 'var emval_free_list', NAMED_FUNCTION)
  result = replaceBetween(result, 'function craftInvokerFunction(', 'function heap32VectorToArray(', INVOKER)
  result = replaceBetween(result, 'function __emval_get_method_caller(', 'function __emval_incref(', METHOD_CALLER)
  if (/new_\(Function|new Function/.test(result)) throw new Error('The face engine still generates code, see scripts/without-eval.js.')
  return result
}

/** Background removal only uses three-dimensional arrays, and reads and writes single values */
const NDARRAY = `var require_ndarray = __commonJS({
  "ndarray"(exports, module) {
    module.exports = (data, shape) => {
      const [, columns, channels] = shape;
      return {
        data,
        shape,
        get: (y, x, c) => data[(y * columns + x) * channels + c],
        set: (y, x, c, value) => { data[(y * columns + x) * channels + c] = value; }
      };
    };
  }
});

`

/** Vite plugin for the copy of ndarray inside the background removal library */
export function backgroundRemovalWithoutEval() {
  return {
    name: 'background-removal-without-eval',
    transform(code, id) {
      if (!/@imgly\/background-removal\/dist\/index\.mjs/.test(id)) return null
      return { code: replaceBetween(code, 'var require_ndarray = __commonJS(', '// ../../node_modules/.pnpm/lodash-es', NDARRAY), map: null }
    },
  }
}
