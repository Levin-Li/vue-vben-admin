package main

import (
	"os"
	"syscall"
)

// 只操作当前用户拥有的专用目录。
func restrictDirectory(path string, info os.FileInfo) error {
	if info.Sys().(*syscall.Stat_t).Uid != uint32(os.Geteuid()) {
		return os.ErrPermission
	}
	if info.Mode().Perm() != 0700 {
		return os.Chmod(path, 0700)
	}
	return nil
}
