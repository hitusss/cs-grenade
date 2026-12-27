import { expect, test } from "vite-plus/test";

import { clientNetworkOf } from "../src/client-network.ts";

test("an IPv6 client can't get a new allowance by changing its address", () => {
  for (const address of [
    "2001:db8:0:1::1",
    "2001:0DB8:0000:0001:ffff:ffff:ffff:ffff",
    "2001:db8:0:1:a:b:c:d",
  ]) {
    expect(clientNetworkOf(address)).toBe("2001:db8:0:1::/64");
  }
});

test("separate networks get separate allowances, however their addresses are shortened", () => {
  expect(clientNetworkOf("2001:db8:0:2::1")).toBe("2001:db8:0:2::/64");
  expect(clientNetworkOf("2001::1:2:3:4:5:6")).toBe("2001:0:1:2::/64");
  expect(clientNetworkOf("::1")).toBe("0:0:0:0::/64");
  expect(clientNetworkOf("203.0.113.7")).toBe("203.0.113.7");
});
