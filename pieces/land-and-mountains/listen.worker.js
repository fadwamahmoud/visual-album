import {measure, arrange} from './listen.js';

onmessage = ({data: {left, right, rate}}) => {
  const map = measure(left, right, rate);
  postMessage({...map, visits: arrange(map)}, [map.pitch.buffer, map.change.buffer, map.strike.buffer, map.ring.buffer, map.loud.buffer, map.air.buffer, map.pan.buffer]);
};
