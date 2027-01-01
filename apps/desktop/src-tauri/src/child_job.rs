//! Ties the engine to this process. The updater ends Crew.exe without running
//! any of our cleanup, and an engine left behind keeps crew-server.exe locked,
//! so the installer could not replace it. Windows closes the job with us.

use std::io;
use std::os::windows::io::AsRawHandle;
use std::process::Child;
use std::sync::OnceLock;
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

/// The job handle, kept open for the life of the process on purpose.
static JOB: OnceLock<isize> = OnceLock::new();

fn create_job() -> io::Result<isize> {
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return Err(io::Error::last_os_error());
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let ok = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            std::ptr::from_ref(&info).cast(),
            std::mem::size_of_val(&info) as u32,
        );
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(job as isize)
    }
}

pub fn end_with_us(child: &Child) -> io::Result<()> {
    let job = *JOB.get_or_init(|| create_job().unwrap_or(0));
    if job == 0 {
        return Err(io::Error::other("could not create a job object"));
    }
    let ok = unsafe { AssignProcessToJobObject(job as HANDLE, child.as_raw_handle() as HANDLE) };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}
