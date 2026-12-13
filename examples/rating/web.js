// The web version of the Rating widget, for hxtWeb. A widget that has a
// web.js beside its module.lcm is drawn by it in the browser; one that has
// none is shown as a picture.
//
// What the server has to know is in these three lines:
// hxtweb properties: rating, starCount, starColor
// hxtweb sets: rating
// hxtweb messages: ratingChanged
hxtWeb.widget('com.hyperxtalk.widget.rating', {
  // hxtWeb sends mouseUp for a click unless told not to; this widget
  // answers clicks itself, as it does on the desktop
  click: false,
  // Called whenever a property or the size changes. w.el is this widget's
  // own element, w.props its properties as text.
  draw: function (w) {
    var SVG = 'http://www.w3.org/2000/svg';
    var maximum = Math.max(1, Number(w.props.starCount) || 5);
    var rating = Number(w.props.rating) || 0;
    var size = Math.min(w.width / maximum, w.height);
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('width', w.width);
    svg.setAttribute('height', w.height);
    for (var star = 1; star <= maximum; star++) {
      var points = [];
      for (var step = 0; step < 10; step++) {
        var radius = size * (step % 2 ? 0.19 : 0.45);
        var angle = step * Math.PI / 5;
        points.push(((star - 0.5) * size + radius * Math.sin(angle)) + ',' + (w.height / 2 - radius * Math.cos(angle)));
      }
      var shape = document.createElementNS(SVG, 'polygon');
      shape.setAttribute('points', points.join(' '));
      shape.setAttribute('fill', star <= rating ? (hxtWeb.colour(w.props.starColor) || 'rgb(240,170,0)') : 'rgb(209,209,209)');
      shape.style.cursor = w.enabled ? 'pointer' : 'default';
      shape.addEventListener('click', (function (chosen) {
        return function () {
          if (!w.enabled) return;
          if (chosen === 1 && rating === 1) chosen = 0;
          // show it at once, tell the widget, then its script
          w.props.rating = String(chosen);
          w.set('rating', chosen);
          w.send('ratingChanged', chosen);
          w.redraw();
        };
      })(star));
      svg.appendChild(shape);
    }
    w.el.textContent = '';
    w.el.appendChild(svg);
  }
});
