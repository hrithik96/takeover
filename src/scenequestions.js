// Match image categories to questions a viewer can actually answer by
// comparing the sampled views. A class alone cannot establish a direction,
// cause or collision. Keep this separate from the video caption planner.
(() => {
 'use strict';
 const comparisons=new Map([
  ['a flame on a candle','Trace the light','Does the bright region change shape, position or both?',
   'Use a fixed edge as a reference. The bright region can flicker while the object underneath stays still.'],
  ['a skateboarder on a road','Lean into a turn','How does the angle of the rider change relative to the road?',
   'Compare the line from the shoulders to the feet. The rider can lean into a turn to stay balanced while changing direction.'],
  ['a soft surface under a weight','Look for a dent','Where does the outline bend relative to its surroundings?',
   'Look at the surface next to the contact point. A local bend can reveal deformation even when the whole object also moves.'],
  ['an object in a container','Watch the rim','What is visible above the rim in each frame?',
   'A nearer edge can conceal part of the scene. Follow a feature on the far side to check what moves in and out of view.'],
  ['a stack of objects','Which part shifts?','Which edges remain aligned as you move between the frames?',
   'Compare the top with the base. A sideways shift at the top can be much larger than one near the point of support.'],
  ['a ball on a pool table','Read the table','Which ball moves farthest relative to the rail?',
   'Use the rail as a reference line. Perspective makes equal distances across the table look shorter near the far edge.'],
  ['a hanging weight','Follow the arc','Does the distance from the support appear to stay constant?',
   'A taut string constrains motion to an arc in a plane. Camera angle and slack can change the apparent distance to the support.'],
  ['a balloon','Watch the outline','Which part of the curved boundary changes most?',
   'A flexible surface can stretch or fold. Compare two points on its outline to separate a change in shape from a shift in position.'],
  ['a mark on a surface','Trace the mark','Which part of the mark stays in the same place?',
   'Slide between the views. A moving tool or reflection can pass across a surface while a mark remains behind.'],
  ['an object on a turntable','Find the centre','Is there a point that stays still while the surrounding details change position?',
   'A point close to a rotation axis travels a shorter distance than one near the edge during the same turn.'],
  ['an object on a ramp','Read the slope','Compare the object with a fixed point on the slope. Which way does it shift?',
   'Gravity has a component along an incline. Two frames show a change in position, but measuring acceleration requires more time samples.'],
  ['a tool holding an object','Follow the contact','Does the point where the two outlines meet change position?',
   'Look at the gap between the edges. Two objects can move together at the point of contact while their other ends move apart.'],
  ['a toy animal','Follow the outline','Does the silhouette shift as one piece or change shape?',
   'Compare the distance between two recognizable points. Turning in depth can change the visible outline of a rigid object.'],
  ['a kitchen object','Find a reference edge','Which edge stays closest to the same spot in both views?',
   'Use a handle or corner as a marker. If one edge stays fixed while another moves, look for a pivot near the fixed edge.'],
  ['a round fruit','Watch the curve','Does the outline keep its shape as the view changes?',
   'Use a surface marking to check for rotation. An unmarked sphere can look the same from many directions.'],
  ['a metal weight','Check the support','What changes where the object meets the surface below it?',
   'Look for a gap or a change in the surface. The image alone cannot tell you how heavy the object is.'],
  ['a square box','Track a corner','Do the corners move in the same direction?',
   'A pure translation shifts all the corners by the same amount in the image plane. Different shifts can suggest rotation or a change in perspective.'],
  ['a ball rolling on a table','Does it turn?','Does a feature on the surface turn as the outline moves?',
   'Look for a marking that turns around the centre. A smooth object can look the same when it rolls and when it slides.']
 ].map(([label,title,question,explanation])=>[label,{title,question,explanation,action:'compare'}]));
 globalThis.TakeoverScenes={
  plan(event,label,compareOnly=false){
   if(label==='liquid pouring into a glass'){
    const locate=!compareOnly&&event.kind==='localized'&&event.score>0;
    return {title:'Follow the liquid',action:locate?'locate':'compare',
     question:locate?'Watch the liquid. Tap where the picture changes most.':'How does the surface of the liquid change between these views?',
     explanation:'Look at the liquid relative to the rim. A rising level, a splash and a reflection can all change the picture. Compare the edge in both views to tell them apart.'};
   }
   const preset=comparisons.get(label);
   return preset?{...preset}:TakeoverMoments.plan(event,label,compareOnly);
  }
 };
})();
