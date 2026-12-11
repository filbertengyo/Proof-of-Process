// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Script, console} from "forge-std/Script.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ITransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {Upgradeable} from "../src/Upgradeable.sol";
import {Proxy} from "../src/Proxy.sol";
import {Counter} from "../src/Counter.sol";
import {DrandOracle} from "../src/DrandOracle.sol";
import {ProofOfProcess} from "../src/ProofOfProcess.sol";

contract DeployScript is Script {
    bytes32 internal constant ADMIN_SLOT = 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;

    /// ERC-7201 slot of OpenZeppelin's Initializable
    bytes32 internal constant INITIALIZABLE_SLOT = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    address internal deployer;
    bytes[] internal steps;
    string internal output;

    function run() public {
        vm.startBroadcast();
        (, deployer,) = vm.readCallers();

        // Contracts start here
        deploy("Counter", type(Counter).creationCode);
        address drand = deploy("DrandOracle", type(DrandOracle).creationCode);

        step(abi.encodeCall(ProofOfProcess.initialize, (DrandOracle(drand)))); // 1
        deploy("ProofOfProcess", type(ProofOfProcess).creationCode);
        // Contracts end here

        vm.stopBroadcast();

        vm.writeJson(output, vm.envString("DEPLOY_OUTPUT"));
    }

    /// Queues a setup step for the next deploy() call.
    function step(bytes memory call) internal {
        steps.push(call);
    }

    /// Deploys a new implementation of `name` and returns its proxy (the existing one, upgraded, or a new one),
    /// running the queued steps the proxy hasn't had yet in the same transaction.
    function deploy(string memory name, bytes memory initCode) internal returns (address proxy) {
        address impl;
        assembly {
            impl := create(0, add(initCode, 0x20), mload(initCode))
        }
        require(impl != address(0), string.concat("failed to deploy ", name));

        string memory key = envKey(name);
        proxy = vm.envOr(key, address(0));
        address admin = proxy == address(0) ? address(0) : address(uint160(uint256(vm.load(proxy, ADMIN_SLOT))));
        if (admin == address(0) && proxy != address(0)) {
            console.log("%s: %s is not a proxy, creating a new one", name, proxy);
        }

        uint64 version = admin == address(0) ? 0 : uint64(uint256(vm.load(proxy, INITIALIZABLE_SLOT)));
        bytes memory call = pendingSteps(name, version);

        if (admin != address(0)) {
            require(
                ProxyAdmin(admin).owner() == deployer,
                string.concat("cannot upgrade ", name, ": deployer does not own its ProxyAdmin")
            );
            ProxyAdmin(admin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), impl, call);
            console.log("%s: upgraded proxy %s to implementation %s", name, proxy, impl);
        } else {
            proxy = address(new Proxy(impl, deployer, call));
            console.log("%s: created proxy %s for implementation %s", name, proxy, impl);
        }
        if (steps.length > version) {
            console.log("%s: ran steps %s to %s", name, version + 1, steps.length);
        }

        delete steps;
        output = vm.serializeAddress("deployments", key, proxy);
    }

    /// CONTRACT_ followed by `name` in upper snake case, e.g. CONTRACT_ERC20_TOKEN.
    function envKey(string memory name) internal pure returns (string memory) {
        bytes memory s = bytes(name);
        bytes memory out = new bytes(s.length * 2);
        uint256 n = 0;
        for (uint256 i = 0; i < s.length; i++) {
            bytes1 c = s[i];
            bool upper = c >= "A" && c <= "Z";
            if (upper && i > 0) {
                bytes1 prev = s[i - 1];
                bool prevUpper = prev >= "A" && prev <= "Z";
                bool nextLower = i + 1 < s.length && s[i + 1] >= "a" && s[i + 1] <= "z";
                if (!prevUpper || nextLower) out[n++] = "_";
            }
            out[n++] = c >= "a" && c <= "z" ? bytes1(uint8(c) - 32) : c;
        }
        assembly {
            mstore(out, n)
        }
        return string.concat("CONTRACT_", string(out));
    }

    /// The call that runs the queued steps after `version`: nothing, the step
    /// itself, or a multicall of all of them.
    function pendingSteps(string memory name, uint64 version) internal view returns (bytes memory) {
        require(
            version <= steps.length,
            string.concat(
                name,
                ": proxy is at step ",
                vm.toString(version),
                " but only ",
                vm.toString(steps.length),
                " are defined; steps must never be removed"
            )
        );
        uint256 count = steps.length - version;
        if (count == 0) return "";
        if (count == 1) return steps[version];

        bytes[] memory calls = new bytes[](count);
        for (uint256 i = 0; i < count; i++) {
            calls[i] = steps[version + i];
        }
        return abi.encodeCall(Upgradeable.multicall, (calls));
    }
}
