// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";

/// Base for every contract deployed behind a Proxy by script/Deploy.s.sol.
abstract contract Upgradeable is Initializable {
    constructor() {
        /// Stop anyone from running the steps on the implementation itself.
        _disableInitializers();
    }

    /// Runs each call against this contract in order, keeping msg.sender, and reverts if any of them does.
    function multicall(bytes[] calldata data) external returns (bytes[] memory results) {
        address implementation = ERC1967Utils.getImplementation();
        results = new bytes[](data.length);
        for (uint256 i = 0; i < data.length; i++) {
            results[i] = Address.functionDelegateCall(implementation, data[i]);
        }
    }
}
