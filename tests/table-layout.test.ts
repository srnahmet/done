import test from 'node:test';
import assert from 'node:assert/strict';
import { tableLayout } from '../src/lib/tableLayout';

test('table seats remain inside the board without overlapping for 2–11 players', () => {
  for (const width of [292, 334, 362, 490, 520, 650, 760, 1000, 1300]) {
    for (let count = 2; count <= 11; count++) {
      for (const self of [-1, 0, count - 1]) {
        const { seats, height, seatWidth, seatHeight } = tableLayout(count, width, self);
        assert.equal(seats.length, count);
        for (const [i, seat] of seats.entries()) {
          assert.ok(seat.x - seatWidth / 2 >= 0 && seat.x + seatWidth / 2 <= width, `seat ${i} horizontal bounds at ${width}/${count}`);
          assert.ok(seat.y - seatHeight / 2 >= 0 && seat.y + seatHeight / 2 <= height, `seat ${i} vertical bounds`);
          for (let j = i + 1; j < count; j++) {
            assert.ok(Math.abs(seat.x - seats[j].x) >= seatWidth || Math.abs(seat.y - seats[j].y) >= seatHeight,
              `seats ${i}/${j} overlap at ${width}px with ${count} players`);
          }
        }
        if (self >= 0) {
          assert.ok(Math.abs(seats[self].x - width / 2) < .01, 'viewer is centered');
          assert.ok(seats[self].y > height / 2, 'viewer sits on bottom side');
        }
      }
    }
  }
});
